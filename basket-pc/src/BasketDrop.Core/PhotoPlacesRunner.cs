namespace BasketDrop;

/// <summary>What '사진 위치 적기' is doing. The number is what the log shows.</summary>
public enum PhotoState
{
    Off = 0,
    Working = 1,
    /// <summary>Nothing to do now; asks again in ten minutes.</summary>
    Idle = 2,
    // waiting, goes on by itself
    LoginNeeded = 10, NoNetwork = 11, ServerRefused = 12, NoFolderOnWeb = 13, OneDriveMissing = 14, OneDriveOff = 15,
    NoSpace = 16, WaitingUpload = 17, Settling = 18, Trouble = 19,
    // stopped, a person turns it on again
    Finished = 30, FiveFailed = 31, CopyHeld = 32, NotSaved = 33, AccountChanged = 35, RecordBroken = 36, Unexpected = 37,
}

/// <summary>One press of the menu: how many photos, and what became of them. Counts only.</summary>
public sealed class PhotoTurn
{
    public Guid Id { get; set; }
    /// <summary><see cref="PhotoPlacesRunner.Test"/>, 10, 200, or 0 for all.</summary>
    public int Step { get; set; }
    public int Left { get; set; }
    /// <summary>Came to its own end (not stopped by a person or by trouble).</summary>
    public bool Ended { get; set; }
    public int Written { get; set; }
    public int Undone { get; set; }
    public int AlreadyRight { get; set; }
    public Dictionary<string, int> NotWritten { get; set; } = new();
    public int Uploaded { get; set; }
    public int Freed { get; set; }
    /// <summary>Uploaded, but the file is not the one written here.</summary>
    public int Different { get; set; }

    public int Handled => Written + Undone + AlreadyRight + NotWritten.Values.Sum();
}

/// <summary>What is kept for one signed-in account. No photo name, number or place.</summary>
public sealed class PhotoMemory
{
    public Guid Device { get; set; }
    public bool On { get; set; }
    public int Streak { get; set; }
    public PhotoState Stopped { get; set; }
    public PhotoTurn Turn { get; set; } = new();
    // What opened the next size, see PhotoPlacesRunner.Judge.
    public bool TestWritten { get; set; }
    public bool TestUndone { get; set; }
    public bool TenDone { get; set; }
    public bool TwoHundredDone { get; set; }
}

/// <summary>The file on the disk: one memory for each account, named by a hash.</summary>
public sealed class PhotoBook
{
    public string Account { get; set; } = "";
    public Dictionary<string, PhotoMemory> Accounts { get; set; } = new();
    /// <summary>Photos that were only downloaded, not written: their space is given back.</summary>
    public List<string> ToFree { get; set; } = new();
}

/// <summary>
/// The worker behind the tray menu [사진 위치 적기] (docs/design/photo-location.md 3절). Off until a person turns it on, and the
/// person also decides how far it goes: ten copies in a test folder, ten photos, two hundred, then the rest. Each size opens
/// only when the one before really wrote photos, all of them arrived in OneDrive, and nothing waits for a person. It hands the
/// photos one by one to <see cref="PhotoPlaceWriter"/> and tells the server only "written" or a fixed reason.
/// </summary>
public sealed class PhotoPlacesRunner
{
    public const int Ask = 20, MaxUploading = 20, StopAfter = 5;
    /// <summary>The first size: ten photos, only from the folder with this name.</summary>
    public const int Test = 1;
    public const string TestFolder = "위치 시험";
    public const long MinFreeBytes = 10L * 1024 * 1024 * 1024;
    public static readonly TimeSpan Every = TimeSpan.FromMinutes(10);
    /// <summary>The server lends the photos for ten minutes; no photo is begun when that is nearly over.</summary>
    private static readonly TimeSpan Lease = TimeSpan.FromMinutes(8);

    private readonly IPhotoPlacesApi _api;
    private readonly IAuthProvider _auth;
    private readonly IOneDrivePc _pc;
    private readonly IPcFiles _files;
    private readonly PhotoPlaceWriter _writer;
    private readonly PhotoVault _vault;
    private readonly string _bookFile, _root;
    private readonly ILog _log;
    private readonly Func<DateTimeOffset> _now;
    private readonly object _gate = new();
    private readonly SemaphoreSlim _one = new(1, 1);
    private readonly SemaphoreSlim _wake = new(0);
    private readonly PhotoBook _book;
    private PhotoMemory _m;
    private PhotoState _state;
    private bool _lookAtAccount = true;

    /// <summary>The state or a count changed (any thread).</summary>
    public event Action? Changed;

    public PhotoPlacesRunner(IPhotoPlacesApi api, IAuthProvider auth, IOneDrivePc pc, IPcFiles files, string root, ILog log,
        Func<DateTimeOffset>? now = null, Action<PhotoStep>? step = null)
    {
        _api = api;
        _auth = auth;
        _pc = pc;
        _files = files;
        _root = root;
        _now = now ?? (() => DateTimeOffset.UtcNow);
        _vault = new PhotoVault(root);
        _writer = new PhotoPlaceWriter(files, pc, _vault, step, _now);
        _bookFile = Path.Combine(root, "state.json");
        _log = log;
        // A file that cannot be read opens nothing: everything is off and the test comes first again.
        _book = AtomicFile.ReadJson<PhotoBook>(_bookFile) is { Account: not null, Accounts: not null, ToFree: not null } b
            && b.Accounts.Values.All(m => m?.Turn?.NotWritten != null) ? b : new PhotoBook();
        _m = MemoryOf(_book.Account);
        _state = _m.On ? PhotoState.Idle : _m.Stopped;
        try { _vault.Copies(); } // so the menu knows from the start whether a copy waits for a person
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } // the first round tries again and says so
    }

    private PhotoMemory MemoryOf(string account) => _book.Accounts.TryGetValue(account, out var m) ? m : _book.Accounts[account] = new PhotoMemory();

    // ---- what the menu reads and presses ----

    public PhotoState State { get { lock (_gate) return _state; } }
    public bool On { get { lock (_gate) return _m.On; } }

    public T Look<T>(Func<PhotoMemory, T> read) { lock (_gate) return read(_m); }
    public int Held => _vault.Count(CopyStage.Held);
    public int Waiting => _vault.Count(CopyStage.Waiting, CopyStage.Writing);
    /// <summary>Copies that have done their work and stay until a person deletes them.</summary>
    public int Deletable => _vault.Count(CopyStage.Kept, CopyStage.Reviewed);

    public bool CanStart(int step)
    {
        lock (_gate)
            return !_m.On && Held == 0 && step switch
            {
                Test => true,
                10 => _m.TestWritten && _m.TestUndone,
                200 => _m.TenDone,
                0 => _m.TwoHundredDone,
                _ => false,
            };
    }

    public bool Start(int step)
    {
        lock (_gate)
        {
            if (!CanStart(step)) return false;
            if (_m.Device == Guid.Empty) _m.Device = Guid.NewGuid();
            _m.On = true;
            _m.Turn = new PhotoTurn { Id = Guid.NewGuid(), Step = step, Left = step == Test ? 10 : step };
            _m.Streak = 0;
            _m.Stopped = PhotoState.Off;
            if (!Save()) return false;
            _state = PhotoState.Idle;
        }
        _log.Write(LogCode.PhotoOn, step);
        Changed?.Invoke();
        Wake();
        return true;
    }

    /// <summary>Stops after the photo that is being written, never in the middle of one.</summary>
    public void Stop() => Stop(PhotoState.Off);

    /// <param name="turn">Only when this turn is still the one that is on.</param>
    private void Stop(PhotoState why, Guid? turn = null)
    {
        lock (_gate)
        {
            if (!_m.On || (turn != null && turn != _m.Turn.Id)) return;
            _m.On = false;
            _m.Stopped = why;
            _m.Turn.Ended = why == PhotoState.Finished;
            Save();
            if (_m.Stopped != PhotoState.NotSaved) _state = why;
        }
        _log.Write(LogCode.PhotoState, (int)why);
        Changed?.Invoke();
    }

    /// <summary>After a sign-in or a press: look again now, also at who is signed in.</summary>
    public void Wake()
    {
        _lookAtAccount = true;
        _wake.Release();
    }

    /// <summary>The photos written (or put back) in this turn, for the window on this PC only: they can be opened and looked at. Never logged or sent.</summary>
    public IReadOnlyList<string> TurnPhotos()
    {
        var turn = Look(m => m.Turn.Id);
        return _vault.Copies(Enum.GetValues<CopyStage>()).Where(c => c.Turn == turn && turn != Guid.Empty && c.Path != null)
            .Select(c => c.Path!).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
    }

    /// <summary>The held copies, with the photo's name for the person at this PC. Never logged.</summary>
    public async Task<IReadOnlyList<PhotoCopy>> HeldCopiesAsync(CancellationToken ct)
    {
        await _one.WaitAsync(ct).ConfigureAwait(false);
        try { return _vault.Copies(CopyStage.Held); }
        finally { _one.Release(); }
    }

    public async Task<(PhotoReturn How, string? Path)> GiveBackAsync(PhotoCopy copy, CancellationToken ct)
    {
        await _one.WaitAsync(ct).ConfigureAwait(false);
        try { return _writer.GiveBack(copy); }
        finally { _one.Release(); Settled(); }
    }

    /// <summary>The photo stays as it is now; the copy stays too, until [사본 지우기].</summary>
    public async Task LeaveAsync(PhotoCopy copy, CancellationToken ct)
    {
        await _one.WaitAsync(ct).ConfigureAwait(false);
        try { _vault.Put(copy with { Stage = CopyStage.Reviewed }); }
        finally { _one.Release(); Settled(); }
    }

    /// <summary>[사본 지우기]: only copies whose photo was uploaded and right, or that a person has looked at.</summary>
    public async Task<int> DeleteCopiesAsync(CancellationToken ct)
    {
        await _one.WaitAsync(ct).ConfigureAwait(false);
        var n = 0;
        try
        {
            foreach (var c in _vault.Copies(CopyStage.Kept, CopyStage.Reviewed)) { _vault.Delete(c); n++; }
            return n;
        }
        finally
        {
            _one.Release();
            _log.Write(LogCode.PhotoCopiesDeleted, n);
            Settled();
        }
    }

    private void Settled()
    {
        lock (_gate)
        {
            if (!_m.On && _m.Stopped == PhotoState.CopyHeld && Held == 0)
            {
                _m.Stopped = _state = PhotoState.Off;
                Save();
            }
        }
        Changed?.Invoke();
    }

    /// <summary>When the counts cannot be kept, the limit could be forgotten: then it does not run at all.</summary>
    private bool Save()
    {
        try { AtomicFile.WriteJson(_bookFile, _book); return true; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            _m.On = false;
            _m.Stopped = _state = PhotoState.NotSaved;
            _log.Write(LogCode.Error);
            return false;
        }
    }

    private TimeSpan Rest(PhotoState state, TimeSpan? delay = null)
    {
        bool changed;
        lock (_gate)
        {
            if (!_m.On && state is not (PhotoState.Settling or PhotoState.Trouble)) state = _m.Stopped;
            changed = _state != state;
            _state = state;
        }
        if (changed) { _log.Write(LogCode.PhotoState, (int)state); Changed?.Invoke(); }
        // while photos go up it looks every minute, so the result shows soon
        return delay ?? (Waiting > 0 ? TimeSpan.FromMinutes(1) : Every);
    }

    // ---- the loop ----

    public async Task RunAsync(CancellationToken ct)
    {
        var delay = TimeSpan.Zero;
        while (!ct.IsCancellationRequested)
        {
            try
            {
                if (delay > TimeSpan.Zero) await _wake.WaitAsync(delay, ct).ConfigureAwait(false);
                while (_wake.Wait(0, CancellationToken.None)) { }
                delay = await RunOnceAsync(ct).ConfigureAwait(false);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { return; }
            catch (Exception e)
            {
                // Never ends quietly with the menu still showing "on": a disk that does not answer is tried again, the rest stops.
                _log.Write(LogCode.Error);
                if (e is IOException or UnauthorizedAccessException) delay = Rest(PhotoState.Trouble, Every);
                else
                {
                    Stop(e is PhotoRecordException ? PhotoState.RecordBroken : PhotoState.Unexpected);
                    delay = Every;
                }
            }
        }
    }

    /// <summary>Waits until no photo is being written, for the program's end. What does not finish is settled at the next start.</summary>
    public bool WaitUntilQuiet(TimeSpan limit)
    {
        if (!_one.Wait(limit)) return false;
        _one.Release();
        return true;
    }

    /// <summary>One round: settle, look at the uploads, ask for up to twenty photos, write them. Returns when to come back.</summary>
    public async Task<TimeSpan> RunOnceAsync(CancellationToken ct)
    {
        await _one.WaitAsync(ct).ConfigureAwait(false);
        try { return await RoundAsync(ct).ConfigureAwait(false); }
        finally { _one.Release(); }
    }

    private async Task<TimeSpan> RoundAsync(CancellationToken ct)
    {
        // Also when it is off and when nobody is signed in: a half-written photo is never left waiting for a menu.
        if (!Settle()) return Rest(PhotoState.Settling, TimeSpan.FromMinutes(1));
        LookAtUploads();
        StopWhenDue(); // the last one of a turn was counted, but the program ended before it stopped
        if (!On && !_lookAtAccount) return Rest(PhotoState.Off);

        string? token;
        try { token = await _auth.GetAccessTokenAsync(ct).ConfigureAwait(false); }
        catch (AuthUnavailableException) { return Rest(PhotoState.NoNetwork); }
        if (token == null || Jwt.StringClaim(token, "sub") is not { Length: > 0 } user) return Rest(PhotoState.LoginNeeded);
        _lookAtAccount = false;
        SeeAccount(PhotoVault.Hash(System.Text.Encoding.UTF8.GetBytes(user))[..32]);
        if (!On) return Rest(PhotoState.Off);
        if (WhyNotNow() is { } wait) return wait;

        var (limit, device, step, turn) = Look(m => (m.Turn.Step == 0 ? Ask : Math.Min(Ask, m.Turn.Left), m.Device, m.Turn.Step, m.Turn.Id));
        var asked = _now();
        // The test asks for its folder only, so the server does not lend or mark any other photo.
        var (outcome, list) = await _api.TodoAsync(token, device, limit, step == Test ? TestFolder : null, ct).ConfigureAwait(false);
        if (outcome != ApiOutcome.Ok) return Refused(outcome);
        if (!list!.On) return Rest(PhotoState.NoFolderOnWeb);
        var rows = list.Rows;
        if (!StillIn(turn)) return On ? TimeSpan.Zero : Rest(PhotoState.Off);
        if (rows.Count == 0 && step == Test && Look(m => m.Turn.Handled) > 0) { Stop(PhotoState.Finished, turn); return Rest(PhotoState.Off); }
        if (rows.Count == 0) return Rest(PhotoState.Idle);
        if (_writer.Roots(_pc.Home(), list.Root) is not { } roots) return Rest(PhotoState.OneDriveMissing);

        int handled = 0, skipped = 0;
        foreach (var row in rows)
        {
            if (ct.IsCancellationRequested) return Rest(PhotoState.Off);
            if (!StillIn(turn)) return On ? TimeSpan.Zero : Rest(PhotoState.Off); // this list belongs to a turn that is over
            if (_now() - asked > Lease) return TimeSpan.Zero; // asks again; the same photos come back
            if (!Settle()) return Rest(PhotoState.Settling, TimeSpan.FromMinutes(1)); // one photo is over before the next begins
            if (WhyNotNow() is { } later) return later;
            Rest(PhotoState.Working);
            if (!StillIn(turn)) return On ? TimeSpan.Zero : Rest(PhotoState.Off); // stopped meanwhile, or a look at the uploads found something for a person
            var r = _writer.Handle(roots, row, step, turn);
            if (r.Outcome == PhotoOutcome.Broken)
            {
                Count(new PhotoResult(PhotoOutcome.Fail, PhotoWhy.WriteFailed), turn); // not told to the server; five in a row stop it all the same
                return Settle() ? TimeSpan.Zero : Rest(PhotoState.Settling, TimeSpan.FromMinutes(1));
            }
            if (r.Outcome == PhotoOutcome.OneDriveOff) return Rest(PhotoState.OneDriveOff);
            Count(r, turn);
            if (r.Outcome == PhotoOutcome.Skip) { skipped++; continue; }
            handled++;
            var told = await _api.ReportAsync(token, device, row, r.Why, ct).ConfigureAwait(false);
            StopWhenDue();
            if (told != ApiOutcome.Ok) return Refused(told); // the photo is asked for again later and is found already right
        }
        LookAtUploads();
        if (!StillIn(turn)) return On ? TimeSpan.Zero : Rest(PhotoState.Off);
        if (step == Test && skipped == 0 && rows.Count < limit) Stop(PhotoState.Finished, turn); // the folder has no more
        if (!On) return Rest(PhotoState.Off);
        return handled > 0 && rows.Count == limit ? TimeSpan.Zero : Rest(PhotoState.Idle);
    }

    /// <summary>False when it was stopped, also when another turn was started right after.</summary>
    private bool StillIn(Guid turn) { lock (_gate) return _m.On && _m.Turn.Id == turn; }

    /// <summary>Another person signed in: what the one before turned on and earned does not carry over.</summary>
    private void SeeAccount(string account)
    {
        lock (_gate)
        {
            if (_book.Account == account) return;
            if (_book.Account.Length == 0)
            {
                _book.Accounts.Remove("");
                _book.Accounts[account] = _m;
                _book.Account = account;
                Save();
                return;
            }
            _m.On = false;
            _m.Stopped = PhotoState.AccountChanged;
            _book.Account = account;
            _m = MemoryOf(account);
            _m.On = false;
            _m.Stopped = _state = PhotoState.AccountChanged;
            Save();
        }
        _log.Write(LogCode.PhotoState, (int)PhotoState.AccountChanged);
        Changed?.Invoke();
    }

    private TimeSpan Refused(ApiOutcome outcome)
    {
        if (outcome == ApiOutcome.LoginRequired) _auth.MarkAccessTokenRejected();
        return Rest(outcome switch { ApiOutcome.LoginRequired => PhotoState.LoginNeeded, ApiOutcome.Rejected => PhotoState.ServerRefused, _ => PhotoState.NoNetwork });
    }

    private TimeSpan? WhyNotNow()
    {
        if (_pc.Home() is not { } home || _files.Find(home) is not (PcLookup.Ok, PcItemKind.Folder, { } full)) return Rest(PhotoState.OneDriveMissing);
        // the copies are written to this app's own folder, which may be on another drive
        if (_pc.FreeBytes(full) < MinFreeBytes || _pc.FreeBytes(_root) < MinFreeBytes) return Rest(PhotoState.NoSpace);
        LookAtUploads();
        return Waiting > MaxUploading ? Rest(PhotoState.WaitingUpload) : null;
    }

    private void Count(PhotoResult r, Guid turn)
    {
        lock (_gate)
        {
            if (r is { Path: not null, CloudOnly: true, Wrote: false } && !_book.ToFree.Contains(r.Path)) _book.ToFree.Add(r.Path);
            if (r.Outcome != PhotoOutcome.Skip && _m.Turn.Id == turn) // the last photo of a turn that is over is not taken from the next one's number
            {
                var t = _m.Turn;
                if (t.Step != 0) t.Left--;
                if (r.Why is { } why)
                {
                    why = r.Shown ?? why;
                    t.NotWritten[why] = t.NotWritten.GetValueOrDefault(why) + 1;
                    if (!PhotoWhy.IsExpected(why)) _m.Streak++;
                }
                else
                {
                    _m.Streak = 0;
                    if (r.Undone) t.Undone++;
                    else if (r.Wrote) t.Written++;
                    else t.AlreadyRight++;
                }
            }
            Save();
        }
        if (r.Outcome == PhotoOutcome.Skip) return;
        if (r.Why is { } code) _log.Write(LogCode.PhotoNotWritten, PhotoWhy.All.ToList().IndexOf(code) + 1);
        else _log.Write(r.Undone ? LogCode.PhotoUndone : LogCode.PhotoWritten);
        Changed?.Invoke();
    }

    private void StopWhenDue()
    {
        var (streak, done, turn) = Look(m => (m.Streak >= StopAfter, m.Turn.Step != 0 && m.Turn.Left <= 0, m.Turn.Id));
        if (streak) Stop(PhotoState.FiveFailed, turn);
        else if (done) Stop(PhotoState.Finished, turn);
    }

    /// <summary>False while a photo from an unfinished write cannot be settled yet. Nothing goes on while a copy waits for a person.</summary>
    private bool Settle()
    {
        var (settled, held, clear) = _writer.Recover(_pc.Home());
        for (var i = 0; i < settled; i++) _log.Write(LogCode.PhotoRecovered);
        if (held > 0) _log.Write(LogCode.PhotoHeld, held);
        if (Held > 0) StopForHeld();
        return clear;
    }

    private void StopForHeld()
    {
        Stop(PhotoState.CopyHeld);
        bool changed;
        lock (_gate)
        {
            changed = _m.Stopped != PhotoState.CopyHeld;
            if (changed) { _m.Stopped = _state = PhotoState.CopyHeld; Save(); } // found while it was off
        }
        if (changed) Changed?.Invoke();
    }

    private void LookAtUploads()
    {
        var (uploaded, held, freed) = _writer.LookAtUploads();
        foreach (var path in Look(_ => _book.ToFree.ToList()))
        {
            try
            {
                if (File.Exists(path))
                {
                    if (_pc.IsUploaded(path) != true) continue;
                    _pc.FreeUpSpace(path);
                    freed++;
                }
                lock (_gate) _book.ToFree.Remove(path);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { } // looked at again next time
        }
        if (uploaded.Count + held.Count + freed > 0)
        {
            lock (_gate)
            {
                _m.Turn.Uploaded += uploaded.Count(c => c.Turn == _m.Turn.Id);
                _m.Turn.Different += held.Count;
                _m.Turn.Freed += freed;
                Save();
            }
            if (held.Count > 0) { _log.Write(LogCode.PhotoHeld, held.Count); StopForHeld(); }
            Changed?.Invoke();
        }
        Judge();
    }

    /// <summary>
    /// Opens the next size: the turn came to its end, really wrote photos (at least half of its size), every one of them is in
    /// OneDrive and right, and no copy waits for a person.
    /// </summary>
    private void Judge()
    {
        bool opened;
        lock (_gate)
        {
            var t = _m.Turn;
            if (_m.On || !t.Ended || t.Different > 0 || Held > 0 || t.Uploaded < t.Written + t.Undone || Waiting > 0) return;
            var before = (_m.TestWritten, _m.TestUndone, _m.TenDone, _m.TwoHundredDone);
            if (t.Step == Test && t.Written >= 5) _m.TestWritten = true;
            if (t.Step == Test && t.Undone >= 5) _m.TestUndone = true;
            if (t.Step == 10 && t.Written >= 5) _m.TenDone = true;
            if (t.Step == 200 && t.Written >= 100) _m.TwoHundredDone = true;
            opened = before != (_m.TestWritten, _m.TestUndone, _m.TenDone, _m.TwoHundredDone);
            if (opened) Save();
        }
        if (opened) Changed?.Invoke();
    }
}

/// <summary>The words the menu and the result window show. Counts only.</summary>
public static class PhotoWords
{
    public static string Step(int step) => step switch
    {
        PhotoPlacesRunner.Test => $"'{PhotoPlacesRunner.TestFolder}' 폴더만 시험하기 (10장)", 0 => "나머지 모두 적기", _ => $"{step}장 적고 멈추기",
    };

    public static string State(PhotoState state, PhotoMemory m) => state switch
    {
        PhotoState.Off => "꺼짐",
        PhotoState.Working or PhotoState.Idle when m.Turn.Step != 0 => $"{(state == PhotoState.Working ? "적는 중" : "켜짐 · 적을 사진 기다리는 중")} · {m.Turn.Left}장 남음",
        PhotoState.Working => "적는 중",
        PhotoState.Idle => "켜짐 · 적을 사진 기다리는 중",
        PhotoState.LoginNeeded => "쉬는 중 · 로그인이 필요해요",
        PhotoState.NoNetwork => "쉬는 중 · 인터넷 연결을 기다려요",
        PhotoState.ServerRefused => "쉬는 중 · 서버가 아직 받지 않아요",
        PhotoState.NoFolderOnWeb => "쉬는 중 · 복둥닷컴에서 고른 원드라이브 사진 폴더가 없어요",
        PhotoState.OneDriveMissing => "쉬는 중 · 이 PC에서 원드라이브 사진 폴더를 찾지 못했어요",
        PhotoState.OneDriveOff => "쉬는 중 · 원드라이브가 꺼져 있거나 멈춰 있어요",
        PhotoState.NoSpace => "쉬는 중 · 빈 공간이 10GB보다 적어요",
        PhotoState.WaitingUpload => "쉬는 중 · 원드라이브에 올라가기를 기다려요",
        PhotoState.Settling => "쉬는 중 · 쓰다 만 사진을 되살리려고 기다려요",
        PhotoState.Trouble => "쉬는 중 · 디스크를 읽거나 쓰지 못했어요",
        PhotoState.Finished => $"{m.Turn.Handled}장을 하고 멈췄어요",
        PhotoState.FiveFailed => "멈췄어요 · 연달아 5장을 못 적었어요",
        PhotoState.CopyHeld => "멈췄어요 · 확인할 사진이 있어요",
        PhotoState.AccountChanged => "멈췄어요 · 로그인한 계정이 바뀌었어요",
        PhotoState.RecordBroken => "멈췄어요 · 되돌리기 기록을 읽지 못했어요",
        PhotoState.Unexpected => "멈췄어요 · 모르는 문제가 생겼어요",
        _ => "멈췄어요 · 이 PC에 기록을 남기지 못했어요",
    };

    public static string Why(string why) => why switch
    {
        PhotoWhy.NotJpeg => "JPG 아님",
        PhotoWhy.NoExif => "사진 정보 칸 없음",
        PhotoWhy.XmpLocation => "다른 자리에 위치가 있음",
        PhotoWhy.TooBig => "사진 정보가 너무 큼",
        PhotoWhy.NoFile => "PC에 파일 없음",
        PhotoWhy.Changed => "목록과 파일이 다르거나 이미 위치가 있음",
        PhotoWhy.Preview => "카메라가 넣은 딸린 그림이 있음",
        PhotoWhy.CheckFailed => "확인이 안 맞아 안 적음",
        _ => "쓰지 못함",
    };

    public static string Return(PhotoReturn how) => how switch
    {
        PhotoReturn.InPlace => "처음 사진으로 되살렸어요.",
        PhotoReturn.NextToIt => "지금 사진은 그대로 두고, 처음 사진을 같은 폴더에 새 파일로 넣었어요.",
        PhotoReturn.InReturnedFolder => "원래 폴더를 찾지 못해, 처음 사진을 이 프로그램의 폴더에 꺼내 두었어요.",
        PhotoReturn.NoCopy => "보관한 사본을 읽지 못했어요.",
        _ => "지금은 되살리지 못했어요. 사진을 연 프로그램을 닫고 다시 해 주세요.",
    };

    public static string Result(PhotoState state, PhotoMemory m, int waiting, int copies, int held)
    {
        var t = m.Turn;
        var lines = new List<string>
        {
            State(state, m), "",
            $"이번 차례 {t.Handled}장",
            $"   적음 {t.Written}장",
            $"   처음 파일 그대로 되돌림 {t.Undone}장",
            $"   이미 맞아서 그대로 둠 {t.AlreadyRight}장",
            $"   못 적음 {t.NotWritten.Values.Sum()}장",
        };
        lines.AddRange(t.NotWritten.Where(x => x.Value > 0).Select(x => $"      {Why(x.Key)} {x.Value}장"));
        lines.Add("");
        lines.Add($"원드라이브에 올라가고 다시 확인함 {t.Uploaded}장 · 기다리는 중 {waiting}장");
        lines.Add($"다시 온라인 전용으로 돌림 {t.Freed}장");
        if (t.Different > 0) lines.Add($"올라간 뒤 내용이 다르거나 찾지 못함 {t.Different}장");
        lines.Add($"보관 중인 원본 사본 {copies}장");
        if (held > 0) lines.Add($"확인할 사진 {held}장");
        return string.Join("\n", lines);
    }

    /// <summary>Name first, then its folder. Only for the window on this PC.</summary>
    public static string Photos(IReadOnlyList<string> paths) =>
        paths.Count == 0 ? "" : "\n\n이번 차례에 적은 사진\n" + string.Join("\n", paths.Select(p => $"   {Path.GetFileName(p)}   ({Path.GetDirectoryName(p)})"));
}
