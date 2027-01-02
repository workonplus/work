namespace BasketDrop;

/// <summary>Fixed codes only. The API takes no free text, so tokens, file names and memo text cannot reach the log.</summary>
public enum LogCode
{
    Started, Stopped, SendOk, SendNotReached, SendUnknown,
    SendRejected, LoginRequired, QueueFull, QueueRecovered, UpdateCheck, UpdateDownloaded, UpdateFailed, Error,
    SignInOk, SignInFailed, SignedOut, NotOwner, ReloginNeeded,
    // 'Web2에서 이 PC 보기' door: opened, closed, a request refused (count = HTTP status), no free port. Never a path.
    DoorOn, DoorOff, DoorRefused, DoorPortsBusy,
    // A file the screen copied onto this PC got its name; a moved original went to the recycle bin. Never a path.
    DoorWrote, DoorTrashed,
    // FILES-내PC쓰기: a rename, new folder, move or copy inside this PC finished. Never a path.
    DoorEdited,
    // S69-31: something dropped on the corner box or the desktop tile went into the queue (count = memos).
    Enqueued,
    // PHOTO-위치넣기 '사진 위치 적기': turned on (count = how many photos, 0 = all), stopped or waiting (count = PhotoState),
    // one photo written, put back to the first file, not written (count = place in PhotoWhy.All + 1), an unfinished write
    // settled after a start, a copy kept aside, kept copies deleted by a person. Never a name, path or place.
    PhotoOn, PhotoState, PhotoWritten, PhotoUndone, PhotoNotWritten, PhotoRecovered, PhotoHeld, PhotoCopiesDeleted,
}

public interface ILog
{
    void Write(LogCode code, int count = 0);
}

public sealed class FileLog : ILog
{
    private readonly string _path;
    private readonly object _gate = new();
    private const long MaxBytes = 256 * 1024;

    public FileLog(string path) { _path = path; }

    public void Write(LogCode code, int count = 0)
    {
        try
        {
            lock (_gate)
            {
                Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
                if (File.Exists(_path) && new FileInfo(_path).Length > MaxBytes)
                    File.Move(_path, _path + ".old", true);
                File.AppendAllText(_path, $"{DateTimeOffset.Now:yyyy-MM-dd HH:mm:ss} {code} {count}{Environment.NewLine}");
            }
        }
        catch { /* logging must never break sending */ }
    }
}

public sealed class NullLog : ILog { public void Write(LogCode code, int count = 0) { } }
