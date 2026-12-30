using System.Drawing.Drawing2D;

namespace BasketDrop.App;

/// <summary>
/// The small drop box that the hot corner opens. It never takes focus (so typing elsewhere is not interrupted), stays
/// above other windows while open, and accepts files, text and pictures dragged onto it. A click opens the Windows
/// file picker (<see cref="TrayApp.PickFiles"/>); PC-끌어놓기세칸: a drag over it splits it into [노트] [잡동사니] [잊지 말기] and the
/// row it is dropped on is where it goes; a double click opens the input window (<see cref="TrayApp.OpenPaste"/>, S69-35). Everything dropped goes through <see cref="DropData.Send"/> and so <see cref="TrayApp.Submit"/>, the same gate as every other entry.
/// Sizes are physical pixels worked out from the monitor's own scale, so it looks the same at 100%, 125% and 150%.
/// </summary>
internal sealed class CornerDropForm : Form
{
    private const int WsExNoActivate = 0x08000000, WsExToolWindow = 0x80, WsExTopmost = 0x8;
    // 복둥닷컴 icon colours (S69-30): charcoal ground, paper W.
    internal static readonly Color Ink = Color.FromArgb(0x22, 0x26, 0x2B);
    internal static readonly Color InkOver = Color.FromArgb(0x33, 0x39, 0x41);
    internal static readonly Color Paper = Color.FromArgb(0xF3, 0xF1, 0xEA);
    internal static readonly Color PaperMuted = Color.FromArgb(0xB8, 0xB5, 0xAC);

    private readonly TrayApp _app;
    private Rectangle _target;
    private int _dpi = 96;
    private bool _dragOver;
    private bool _busy;
    // PC-끌어놓기세칸: the three rows shown while a drag is over the box; the row it is dropped on is where it goes.
    private readonly DropSlotState _slots = new();
    private readonly System.Windows.Forms.Timer _clickTimer = new();
    private bool _clickPending;
    private Point _clickAt;
    private long _clickMs;

    /// <summary>Raised after something was dropped (or the file picker was opened), so the watcher closes the box.</summary>
    public event Action? Dropped;

    /// <summary>True while a drag is over the box or a question about the drop is on screen; the box must stay.</summary>
    public bool HoldOpen => _dragOver || _busy;

    public CornerDropForm(TrayApp app)
    {
        _app = app;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        AllowDrop = true;
        DoubleBuffered = true;
        BackColor = Ink;
        Cursor = Cursors.Hand;
        Text = "복둥닷컴 화면 구석 칸";
        AccessibleName = "복둥닷컴으로";
        AccessibleDescription = "파일·글·사진을 여기에 끌어다 놓으면 복둥닷컴으로 보냅니다. 누르면 파일 선택 창, 두 번 누르면 붙여넣기 창이 열립니다.";
        _clickTimer.Interval = Math.Max(100, SystemInformation.DoubleClickTime);
        _clickTimer.Tick += (_, _) => SingleClick();
    }

    protected override bool ShowWithoutActivation => true;

    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.ExStyle |= WsExNoActivate | WsExToolWindow | WsExTopmost;
            return cp;
        }
    }

    public void ShowBox(Rectangle bounds, int dpi, CornerChoice corner)
    {
        _target = bounds;
        _dpi = dpi;
        _dragOver = false;
        _slots.Leave();
        _busy = false;
        Bounds = bounds;
        if (!Visible) Visible = true; // ShowWithoutActivation: shown with SW_SHOWNOACTIVATE
        Bounds = bounds; // again, in case Windows moved it while it appeared on a monitor with another scale
        Invalidate();
    }

    public void HideBox()
    {
        _dragOver = false;
        _slots.Leave();
        if (_busy) return;
        if (Visible) Visible = false;
    }

    /// <summary>Keep our own size when the box lands on a monitor with another scale; it is already sized for that monitor.</summary>
    protected override void OnDpiChanged(DpiChangedEventArgs e)
    {
        e.Cancel = true;
        base.OnDpiChanged(e);
        if (!_target.IsEmpty) Bounds = _target;
    }

    private int S(int v) => CornerGeometry.Scale(v, _dpi);

    private static GraphicsPath RoundRect(Rectangle r, int radius)
    {
        var path = new GraphicsPath();
        var d = Math.Max(2, radius * 2);
        path.AddArc(r.Left, r.Top, d, d, 180, 90);
        path.AddArc(r.Right - d, r.Top, d, d, 270, 90);
        path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
        path.AddArc(r.Left, r.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.Clear(_dragOver ? InkOver : Ink);
        if (_slots.Split && !_busy)
        {
            PaintRows(g);
            return;
        }

        var inner = new Rectangle(S(8), S(8), Width - S(16), Height - S(16));
        using (var pen = new Pen(_dragOver ? Paper : PaperMuted, Math.Max(1, S(2))) { DashStyle = DashStyle.Dash })
        using (var path = RoundRect(inner, S(8)))
            g.DrawPath(pen, path);

        var title = _busy ? "담는 중…" : "복둥닷컴으로";
        var sub = _busy ? "" : _dragOver ? "놓으면 올려요" : "끌어 놓기";
        using var big = new Font("Malgun Gothic", S(17), FontStyle.Bold, GraphicsUnit.Pixel);
        using var small = new Font("Malgun Gothic", S(12), GraphicsUnit.Pixel);
        var titleBox = new Rectangle(inner.Left, inner.Top + S(18), inner.Width, S(30));
        var subBox = new Rectangle(inner.Left, titleBox.Bottom + S(6), inner.Width, S(22));
        const TextFormatFlags centered = TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis;
        TextRenderer.DrawText(g, title, big, titleBox, Paper, centered);
        if (sub.Length > 0) TextRenderer.DrawText(g, sub, small, subBox, PaperMuted, centered);
    }

    /// <summary>
    /// The three rows over the whole box (the same rows <see cref="DropSlots.At"/> hits): the row under the mouse is paper with
    /// charcoal letters, the others charcoal with paper letters, a thin line between.
    /// </summary>
    private void PaintRows(Graphics g)
    {
        using var font = new Font("Malgun Gothic", S(15), FontStyle.Regular, GraphicsUnit.Pixel);
        using var bold = new Font("Malgun Gothic", S(15), FontStyle.Bold, GraphicsUnit.Pixel);
        using var line = new Pen(PaperMuted, Math.Max(1, S(1)));
        const TextFormatFlags centered = TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine | TextFormatFlags.EndEllipsis;
        foreach (var dest in DropSlots.Order)
        {
            var (top, height) = DropSlots.Row(dest, Height);
            var row = new Rectangle(0, top, Width, height);
            var on = _slots.Hover == dest;
            if (on)
            {
                using var brush = new SolidBrush(Paper);
                g.FillRectangle(brush, row);
            }
            TextRenderer.DrawText(g, SlotWords.Label(dest, _app.JunkLabel), on ? bold : font, row, on ? Ink : Paper, centered);
            if (dest != DropSlots.Order[^1]) g.DrawLine(line, S(8), row.Bottom - 1, Width - S(8), row.Bottom - 1);
        }
    }

    // ---- click: pick files; double click: the input window ----

    protected override void OnMouseUp(MouseEventArgs e)
    {
        base.OnMouseUp(e);
        if (e.Button != MouseButtons.Left || _busy) return;
        var at = Cursor.Position;
        var ms = Environment.TickCount64;
        if (_clickPending && DoubleClickRule.IsDouble(_clickAt, _clickMs, at, ms, _clickTimer.Interval, SystemInformation.DoubleClickSize))
        {
            CancelClick();
            var anchor = Bounds;
            var dpi = _dpi;
            Dropped?.Invoke();
            _app.OpenPaste(anchor, dpi);
            return;
        }
        // Wait a moment: a second click turns this into a double click.
        _clickPending = true;
        _clickAt = at;
        _clickMs = ms;
        _clickTimer.Stop();
        _clickTimer.Start();
    }

    private void SingleClick()
    {
        CancelClick();
        if (_busy || IsDisposed) return;
        Dropped?.Invoke();
        _app.PickFiles(null, _dpi);
    }

    private void CancelClick()
    {
        _clickPending = false;
        _clickTimer.Stop();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _clickTimer.Dispose();
        base.Dispose(disposing);
    }

    // ---- drag and drop ----

    /// <summary>The drag's height inside the box (drag events give screen coordinates).</summary>
    private int DragY(DragEventArgs e) => PointToClient(new Point(e.X, e.Y)).Y;

    protected override void OnDragEnter(DragEventArgs e)
    {
        base.OnDragEnter(e);
        e.Effect = !_busy && DropData.Accepts(e.Data) ? DragDropEffects.Copy : DragDropEffects.None;
        _dragOver = e.Effect != DragDropEffects.None;
        _slots.Enter(_dragOver, DragY(e), Height);
        Invalidate();
    }

    protected override void OnDragOver(DragEventArgs e)
    {
        base.OnDragOver(e);
        e.Effect = !_busy && DropData.Accepts(e.Data) ? DragDropEffects.Copy : DragDropEffects.None;
        if (_slots.Move(DragY(e), Height)) Invalidate();
    }

    protected override void OnDragLeave(EventArgs e)
    {
        base.OnDragLeave(e);
        _dragOver = false;
        _slots.Leave();
        Invalidate();
    }

    protected override void OnDragDrop(DragEventArgs e)
    {
        base.OnDragDrop(e);
        _dragOver = false;
        var slot = _slots.Drop(DragY(e), Height);
        // Copy what was dropped now, then answer the program it came from at once; any question is asked afterwards
        // so the other program (e.g. Explorer) is not left waiting while a message box is open.
        var items = DropData.Read(e.Data);
        if (items.IsEmpty)
        {
            Invalidate();
            ToastForm.Show(DropData.Unsupported, true);
            return;
        }
        _busy = true;
        Invalidate();
        BeginInvoke(new Action(() => Send(items, slot)));
    }

    private void Send(DroppedItems items, DropDest? slot)
    {
        try
        {
            DropData.Send(_app, items, this, slot: slot);
        }
        finally
        {
            _busy = false;
            Dropped?.Invoke();
        }
    }
}
