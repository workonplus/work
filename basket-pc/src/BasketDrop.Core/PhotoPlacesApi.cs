using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace BasketDrop;

/// <summary>One photo to write. Lat and Lon null = take the place out again.</summary>
public sealed record PhotoTodo(string Item, string Rev, double? Lat, double? Lon, IReadOnlyList<string> Folders, string Name, long Size, string? Sha1);

/// <param name="On">False when no photo folder is chosen on the web.</param>
/// <param name="Root">The chosen folder inside OneDrive ("" = the top), as the server keeps it.</param>
public sealed record PhotoTodoList(bool On, string Root, IReadOnlyList<PhotoTodo> Rows);

public interface IPhotoPlacesApi
{
    /// <param name="folder">Only photos directly in a folder of this name; the server leaves every other photo alone. Null = all.</param>
    Task<(ApiOutcome Outcome, PhotoTodoList? List)> TodoAsync(string token, Guid device, int limit, string? folder, CancellationToken ct);
    /// <param name="why">Null = written. Otherwise one of <see cref="PhotoWhy"/>.</param>
    Task<ApiOutcome> ReportAsync(string token, Guid device, PhotoTodo row, string? why, CancellationToken ct);
}

/// <summary>
/// The two server functions of docs/design/photo-location.md 5절, called with this app's own login. The server decides whose
/// photos these are; what it answers is only data here: a row that is not exactly in the agreed shape refuses the whole answer.
/// Only the photo's number, its revision and a fixed code go to the server, never a path, name or place.
/// </summary>
public sealed class HttpPhotoPlacesApi : IPhotoPlacesApi, IDisposable
{
    private static readonly Regex ItemShape = new("^[A-Za-z0-9!_.-]{1,200}$", RegexOptions.CultureInvariant);
    private static readonly Regex RevShape = new("^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$", RegexOptions.CultureInvariant);
    private static readonly Regex Sha1Shape = new("^[0-9A-Fa-f]{40}$", RegexOptions.CultureInvariant);

    private readonly string _baseUrl;
    private readonly string _key;
    private readonly HttpClient _http;

    public HttpPhotoPlacesApi(string baseUrl = HttpBasketApi.DefaultBaseUrl, string key = HttpBasketApi.DefaultPublishableKey)
    {
        var uri = new Uri(baseUrl);
        if (uri.Scheme != Uri.UriSchemeHttps && !(uri.Scheme == Uri.UriSchemeHttp && uri.IsLoopback))
            throw new ArgumentException("HTTPS is required.", nameof(baseUrl));
        _baseUrl = baseUrl.TrimEnd('/');
        _key = key;
        _http = new HttpClient(new SocketsHttpHandler { AllowAutoRedirect = false, ConnectTimeout = TimeSpan.FromSeconds(15) })
        {
            Timeout = TimeSpan.FromSeconds(60),
            MaxResponseContentBufferSize = 1024 * 1024,
        };
    }

    public void Dispose() => _http.Dispose();

    public async Task<(ApiOutcome Outcome, PhotoTodoList? List)> TodoAsync(string token, Guid device, int limit, string? folder, CancellationToken ct)
    {
        var (outcome, body) = await (folder == null
            ? CallAsync(token, "app_photo_user_places_todo", new { p_device = device, p_limit = limit }, ct)
            : CallAsync(token, "app_photo_user_places_todo_folder", new { p_device = device, p_limit = limit, p_folder = folder }, ct)).ConfigureAwait(false);
        if (outcome != ApiOutcome.Ok) return (outcome, null);
        var list = Parse(body!, limit);
        if (folder != null && list?.Rows.Any(r => r.Folders.Count == 0 || r.Folders[^1] != folder) == true) return (ApiOutcome.Rejected, null);
        return list == null ? (ApiOutcome.Rejected, null) : (ApiOutcome.Ok, list);
    }

    public async Task<ApiOutcome> ReportAsync(string token, Guid device, PhotoTodo row, string? why, CancellationToken ct) =>
        (await CallAsync(token, "app_photo_user_places_report",
            new { p_device = device, p_rows = new[] { new[] { row.Item, row.Rev, why == null ? "done" : "fail", why } } }, ct).ConfigureAwait(false)).Outcome;

    private async Task<(ApiOutcome Outcome, string? Body)> CallAsync(string token, string function, object args, CancellationToken ct)
    {
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, $"{_baseUrl}/rest/v1/rpc/{function}")
            {
                Content = new StringContent(JsonSerializer.Serialize(args), Encoding.UTF8, "application/json"),
            };
            req.Headers.TryAddWithoutValidation("apikey", _key);
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            using var resp = await _http.SendAsync(req, ct).ConfigureAwait(false);
            if (resp.StatusCode == HttpStatusCode.OK) return (ApiOutcome.Ok, await resp.Content.ReadAsStringAsync(ct).ConfigureAwait(false));
            return (resp.StatusCode == HttpStatusCode.Unauthorized ? ApiOutcome.LoginRequired
                : (int)resp.StatusCode >= 500 ? ApiOutcome.NotReached : ApiOutcome.Rejected, null);
        }
        catch (Exception e) when (e is HttpRequestException or IOException || (e is OperationCanceledException && !ct.IsCancellationRequested))
        {
            return (ApiOutcome.NotReached, null); // both calls may be asked again: a photo already written is only looked at
        }
    }

    public static PhotoTodoList? Parse(string body, int limit)
    {
        try
        {
            using var doc = JsonDocument.Parse(body);
            var root = doc.RootElement;
            var on = root.GetProperty("on").GetBoolean();
            if (!on) return new PhotoTodoList(false, "", Array.Empty<PhotoTodo>());
            var rows = new List<PhotoTodo>();
            foreach (var r in root.GetProperty("rows").EnumerateArray())
            {
                if (r.GetArrayLength() != 8) return null;
                string item = Text(r[0]), rev = Text(r[1]), name = Text(r[5]);
                double? lat = Number(r[2]), lon = Number(r[3]);
                var sha1 = r[7].ValueKind == JsonValueKind.Null ? null : Text(r[7]);
                if (!ItemShape.IsMatch(item) || !RevShape.IsMatch(rev) || (sha1 != null && !Sha1Shape.IsMatch(sha1))) return null;
                if (lat == null != (lon == null)) return null;
                if (lat is { } a && (!JpegExif.ValidPlace(a, lon!.Value) || (a == 0 && lon == 0))) return null;
                rows.Add(new PhotoTodo(item, rev, lat, lon, r[4].EnumerateArray().Select(Text).ToList(), name, r[6].GetInt64(), sha1));
            }
            return rows.Count > limit || rows.Select(r => r.Item).Distinct().Count() != rows.Count ? null : new PhotoTodoList(true, Text(root.GetProperty("root")), rows);
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException or KeyNotFoundException or FormatException or IndexOutOfRangeException)
        {
            return null;
        }
    }

    private static string Text(JsonElement e) => e.ValueKind == JsonValueKind.String ? e.GetString()! : throw new FormatException();
    private static double? Number(JsonElement e) => e.ValueKind == JsonValueKind.Null ? null : e.GetDouble();
}
