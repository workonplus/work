using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using Xunit;

namespace BasketDrop.Tests;

/// <summary>Made-up photos shared with the TypeScript part (scripts/build-jpeg-exif-parity.mjs).</summary>
public static class ParityPhotos
{
    private static readonly Lazy<JsonDocument> Doc = new(() => JsonDocument.Parse(File.ReadAllText(Find())));

    private static string Find([System.Runtime.CompilerServices.CallerFilePath] string here = "")
    {
        foreach (var from in new[] { AppContext.BaseDirectory, Path.GetDirectoryName(here)! })
            for (var dir = new DirectoryInfo(from); dir != null; dir = dir.Parent)
            {
                var file = Path.Combine(dir.FullName, "tests", "fixtures", "jpeg-exif-parity.json");
                if (File.Exists(file)) return file;
            }
        throw new InvalidOperationException("jpeg-exif-parity.json not found");
    }

    public static JsonElement Cases => Doc.Value.RootElement.GetProperty("cases");
    public static JsonElement Inputs => Doc.Value.RootElement.GetProperty("inputs");

    public static byte[] Input(int index) => Unpack(Inputs[index]);

    public static byte[] Named(string name) => Unpack(Inputs.EnumerateArray().Single(i => i[0].GetString() == name));

    private static byte[] Unpack(JsonElement input)
    {
        using var inflate = new DeflateStream(new MemoryStream(Convert.FromBase64String(input[1].GetString()!)), CompressionMode.Decompress);
        using var made = new MemoryStream();
        inflate.CopyTo(made);
        var bytes = made.ToArray();
        Assert.Equal(input[2].GetString(), Hex(bytes));
        return bytes;
    }

    public static string Hex(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
}

public class JpegExifTests
{
    [Fact]
    public void The_same_input_gives_the_same_bytes_as_the_typescript_part()
    {
        int same = 0, refused = 0;
        foreach (var c in ParityPhotos.Cases.EnumerateArray())
        {
            var bytes = ParityPhotos.Input(c[0].GetInt32());
            foreach (var edit in c[1].EnumerateArray()) bytes[edit[0].GetInt32()] = edit[1].GetByte();
            (double, double)? place = c[2].ValueKind == JsonValueKind.Null ? null : (c[2][0].GetDouble(), c[2][1].GetDouble());
            var (made, fail) = JpegExif.WritePlace(bytes, place, c[3].GetBoolean());
            if (c[4].ValueKind == JsonValueKind.Null)
            {
                Assert.True(made == null && fail == c[5].GetString(), $"{c} → {fail}");
                refused++;
                continue;
            }
            Assert.True(made != null && ParityPhotos.Hex(made) == c[4].GetString(), $"{c} → {fail}");
            var meta = JpegExif.Read(made!).Meta!;
            Assert.Equal(c[5][0].ValueKind == JsonValueKind.Null ? null : c[5][0].GetDouble(), meta.Lat);
            Assert.Equal(c[5][1].ValueKind == JsonValueKind.Null ? null : c[5][1].GetDouble(), meta.Lon);
            same++;
        }
        Assert.True(same > 700 && refused > 100, $"{same} same, {refused} refused");
    }

    [Theory]
    [InlineData("II camera, no place")]
    [InlineData("MM camera, no place")]
    [InlineData("II phone, place")]
    [InlineData("II thumbnail, no place")]
    [InlineData("MM thumbnail, place")]
    [InlineData("II place list without a place")]
    [InlineData("XMP without a place")]
    public void Only_the_place_changes_and_putting_the_old_part_back_gives_the_first_file(string name)
    {
        var photo = ParityPhotos.Named(name);
        foreach (var place in new (double, double)?[] { (-33.86514, 151.2099), null })
        {
            var made = JpegExif.WritePlace(photo, place, true).Bytes!;
            Assert.True(JpegExif.SameOutsideExif(photo, made));
            Assert.Equal(JpegExif.FieldsExceptPlace(photo), JpegExif.FieldsExceptPlace(made));
            var (before, after) = (JpegExif.Read(photo).Meta!, JpegExif.Read(made).Meta!);
            Assert.Equal(before with { Lat = null, Lon = null }, after with { Lat = null, Lon = null });
            Assert.Equal("SYNTH", after.Make);
            var old = JpegExif.Span(photo)!.Value;
            Assert.Equal(photo, JpegExif.Splice(made, JpegExif.Span(made)!.Value, photo.AsSpan(old.Start, old.Length).ToArray()));
        }
    }

    [Theory]
    [InlineData("no Exif, JFIF")]
    [InlineData("no Exif, no JFIF")]
    public void A_photo_without_Exif_gets_one_part_and_can_lose_it_again(string name)
    {
        var photo = ParityPhotos.Named(name);
        Assert.Equal(JpegExif.NoExif, JpegExif.WritePlace(photo, (35.1, 129.04), false).Fail);
        var made = JpegExif.WritePlace(photo, (35.1, 129.04), true).Bytes!;
        Assert.Equal(35.1, JpegExif.Read(made).Meta!.Lat);
        Assert.True(JpegExif.SameOutsideExif(photo, made));
        Assert.Equal(photo, JpegExif.Splice(made, JpegExif.Span(made)!.Value, Array.Empty<byte>()));
    }

    [Fact]
    public void A_changed_picture_byte_time_camera_or_thumbnail_is_noticed()
    {
        var photo = ParityPhotos.Named("II thumbnail, no place");
        var fields = JpegExif.FieldsExceptPlace(photo)!;
        var span = JpegExif.Span(photo)!.Value;
        for (var i = 0; i < photo.Length; i++)
        {
            var bad = (byte[])photo.Clone();
            bad[i] ^= 0x10;
            var inside = i >= span.Start && i < span.Start + span.Length;
            if (!inside) Assert.False(JpegExif.SameOutsideExif(photo, bad), $"byte {i}");
        }
        foreach (var word in new[] { "2026:10:01 19:00:00", "SYNTH", "Cam 1", "+09:00" })
        {
            var bad = (byte[])photo.Clone();
            bad[bad.AsSpan().IndexOf(System.Text.Encoding.ASCII.GetBytes(word))]++;
            Assert.NotEqual(fields, JpegExif.FieldsExceptPlace(bad));
        }
        var thumb = (byte[])photo.Clone();
        thumb[span.Start + span.Length - 1]++;
        Assert.NotEqual(fields, JpegExif.FieldsExceptPlace(thumb));
    }
}
