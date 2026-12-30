namespace BasketDrop;

/// <summary>Which of the four tray pictures to show (app/icons/faces/00.png, built by basket-pc/tools/make-icon.py).</summary>
public enum TrayPicture
{
    /// <summary>Signed in, nothing waiting: the program icon (app.ico).</summary>
    Normal,
    /// <summary>Signed in, something waiting to be sent: small orange dot at the bottom right.</summary>
    Pending,
    /// <summary>Login needed: dim grey.</summary>
    SignedOut,
    /// <summary>Login needed and something waiting: dim grey with the orange dot.</summary>
    SignedOutPending,
}

/// <summary>
/// The tray's look, worked out from the queue items and the login state the program already keeps
/// (no state of its own). TrayApp.RefreshTray is the only caller and the only place that shows it.
/// </summary>
public sealed record TrayStatus(TrayPicture Picture, int Waiting, int NeedsCheck, string Tooltip)
{
    // S63-09 PC도우미구분: 웹 앱 자체와 헷갈리지 않게 하는 일을 이름에 담는다. 옛 이름은 RenamedShortcuts.OldFileNames.
    // BRAND-복둥닷컴(사용자 결정 2026-12-29): 앱 이름이 WORK ON+에서 복둥닷컴으로 바뀌어 '복둥닷컴 파일 올리기'(0.9.3부터). 설치 ID·실행 파일·설치 폴더·자동 시작 이름은 그대로.
    public const string Name = "복둥닷컴 파일 올리기";

    /// <summary>Windows cuts the tray tooltip; keep it within the old, safe limit.</summary>
    public const int TooltipMax = 63;

    public static bool IsWaiting(ItemState s) => s is ItemState.Pending or ItemState.Sending or ItemState.NotReached or ItemState.LoginRequired;

    public static bool IsNeedsCheck(ItemState s) => s is ItemState.Unknown or ItemState.Rejected;

    public static TrayStatus From(IEnumerable<ItemState> states, AuthState auth)
    {
        var list = states.ToList();
        var waiting = list.Count(IsWaiting);
        var check = list.Count(IsNeedsCheck);
        var signedIn = auth == AuthState.SignedIn;
        var picture = signedIn
            ? (waiting > 0 ? TrayPicture.Pending : TrayPicture.Normal)
            : (waiting > 0 ? TrayPicture.SignedOutPending : TrayPicture.SignedOut);

        var lines = new List<string> { Name };
        if (!signedIn) lines.Add(auth == AuthState.ReloginNeeded ? "다시 로그인 필요" : "로그인 필요");
        if (waiting > 0) lines.Add($"보낼 것 {waiting}개 대기 중");
        if (check > 0) lines.Add($"확인 필요 {check}개");
        if (lines.Count == 1) lines.Add("로그인됨 · 보낼 것 없음");
        var text = string.Join("\n", lines);
        if (text.Length > TooltipMax) text = text[..TooltipMax];
        return new TrayStatus(picture, waiting, check, text);
    }
}
