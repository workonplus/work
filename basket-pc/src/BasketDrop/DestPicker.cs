namespace BasketDrop.App;

/// <summary>
/// PC-끌어놓기세칸(사용자 결정 2026-11-30 "누를 때마다 고르기"): one row of three small buttons [노트] [잡동사니] [잊지 말기]
/// under the input window (<see cref="PasteForm"/>) and in the small window after the file-pick window (<see cref="DestChoiceForm"/>).
/// Pressing one (click, Enter, Space) sends there (<see cref="Picked"/>). The chosen one (<see cref="Chosen"/>: the place used last, or 잊지 말기) is
/// filled, has the focus first and is where Ctrl+Enter in the input window sends. Real buttons, so Tab and Shift+Tab move between
/// them, Space is a click, Enter (through the window) presses the focused one and Left/Right move the focus (<see cref="DestChoice.Key"/>).
/// </summary>
internal sealed class DestPicker : Panel
{
    private readonly Dictionary<DropDest, Button> _buttons = new();
    public event Action<DropDest>? Picked;

    public DestPicker(DropDest chosen, string? junkLabel)
    {
        Chosen = chosen;
        BackColor = TileArt.Paper;
        TabStop = false;
        var tab = 0;
        foreach (var dest in DropSlots.Order)
        {
            var label = SlotWords.Label(dest, junkLabel);
            var b = new Button
            {
                Text = label,
                Tag = dest,
                FlatStyle = FlatStyle.Flat,
                UseVisualStyleBackColor = false,
                AutoEllipsis = true,
                Cursor = Cursors.Hand,
                TabIndex = tab++,
                TabStop = true,
                AccessibleName = label + "로 보내기",
            };
            b.Click += (_, _) => Press(dest);
            b.KeyDown += OnKey;
            b.PreviewKeyDown += (_, e) => { if (e.KeyCode is Keys.Left or Keys.Right) e.IsInputKey = true; };
            _buttons[dest] = b;
            Controls.Add(b);
        }
        ApplyLook();
    }

    /// <summary>The filled button: where Ctrl+Enter sends and which takes the focus first.</summary>
    public DropDest Chosen { get; private set; }

    /// <summary>Top to bottom = left to right, the same order as the drop rows.</summary>
    internal IReadOnlyList<Button> Buttons => DropSlots.Order.Select(d => _buttons[d]).ToList();

    internal Button ButtonOf(DropDest dest) => _buttons[dest];

    /// <summary>The button with the focus, if any.</summary>
    internal DropDest? FocusedDest
    {
        get
        {
            foreach (var (dest, b) in _buttons) if (b.Focused) return dest;
            return null;
        }
    }

    /// <summary>A button was pressed (click, Enter, Space): send there.</summary>
    internal void Press(DropDest dest)
    {
        Chosen = dest;
        ApplyLook();
        Picked?.Invoke(dest);
    }

    public void FocusChosen() => _buttons[Chosen].Focus();

    /// <summary>The 잡동사니 button shows the receive folder's own name once it is known.</summary>
    public void Relabel(string? junkLabel)
    {
        var b = _buttons[DropDest.Junk];
        b.Text = SlotWords.Label(DropDest.Junk, junkLabel);
        b.AccessibleName = b.Text + "로 보내기";
    }

    /// <summary>Lays the three buttons out across <paramref name="width"/> on the monitor's scale; returns the row height.</summary>
    public int Arrange(int width, int dpi)
    {
        var gap = CornerGeometry.Scale(6, dpi);
        var height = CornerGeometry.Scale(24, dpi);
        var each = (width - 2 * gap) / 3;
        var x = 0;
        var i = 0;
        foreach (var b in Buttons)
        {
            var w = i == 2 ? width - x : each;
            b.Bounds = new Rectangle(x, 0, w, height);
            b.Font = new Font("Malgun Gothic", CornerGeometry.Scale(12, dpi), GraphicsUnit.Pixel);
            x += w + gap;
            i++;
        }
        Size = new Size(width, height);
        return height;
    }

    private void OnKey(object? sender, KeyEventArgs e)
    {
        if (sender is not Button { Tag: DropDest focused } || e.Modifiers != Keys.None) return;
        // Enter reaches the window first (its ProcessCmdKey presses the focused button); Space is the button's own click.
        var name = e.KeyCode switch { Keys.Left => DestKeyName.Left, Keys.Right => DestKeyName.Right, _ => DestKeyName.Other };
        if (DestChoice.Key(name, focused) is not { Send: false } key) return;
        e.Handled = true;
        _buttons[key.Dest].Focus();
    }

    private void ApplyLook()
    {
        foreach (var (dest, b) in _buttons)
        {
            var on = dest == Chosen;
            b.BackColor = on ? TileArt.Navy : TileArt.Paper;
            b.ForeColor = on ? TileArt.Paper : TileArt.Navy;
            b.FlatAppearance.BorderColor = on ? TileArt.Navy : TileArt.Edge;
            b.FlatAppearance.BorderSize = 1;
            b.FlatAppearance.MouseOverBackColor = on ? CornerDropForm.InkOver : TileArt.PaperOver;
        }
    }
}

/// <summary>
/// PC-끌어놓기세칸: the small window after the file-pick window. The file-pick window is the usual Windows window, which takes no
/// buttons of ours (it would need the COM IFileDialogCustomize path, a second window kind to keep). So the place is chosen here,
/// right after: "파일 N개 · 어디로 보낼까요?" and the three buttons. Esc or closing sends nothing.
/// </summary>
internal sealed class DestChoiceForm : Form
{
    private readonly DestPicker _picker;
    private readonly Label _label = new() { AutoEllipsis = true, TextAlign = ContentAlignment.MiddleLeft };

    public DestChoiceForm(DropDest chosen, string? junkLabel, string what, int dpi)
    {
        FormBorderStyle = FormBorderStyle.FixedToolWindow;
        MinimizeBox = false;
        MaximizeBox = false;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        AutoScaleMode = AutoScaleMode.None;
        KeyPreview = true;
        BackColor = TileArt.Paper;
        Text = "복둥닷컴으로 보낼 곳";
        AccessibleName = Text;
        _label.Text = $"{what} · 어디로 보낼까요?";
        _label.ForeColor = TileArt.Navy;
        _picker = new DestPicker(chosen, junkLabel);
        _picker.Picked += dest => { Result = dest; DialogResult = DialogResult.OK; Close(); };
        Controls.Add(_label);
        Controls.Add(_picker);

        int S(int v) => CornerGeometry.Scale(v, dpi);
        var pad = S(10);
        var width = S(300);
        _label.Font = new Font("Malgun Gothic", S(12), GraphicsUnit.Pixel);
        _label.Bounds = new Rectangle(pad, pad, width - 2 * pad, S(20));
        var row = _picker.Arrange(width - 2 * pad, dpi);
        _picker.Location = new Point(pad, _label.Bottom + S(8));
        ClientSize = new Size(width, _picker.Top + row + pad);
        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        Location = new Point(Math.Clamp(Cursor.Position.X - Width / 2, area.Left, area.Right - Width),
            Math.Clamp(Cursor.Position.Y - Height / 2, area.Top, area.Bottom - Height));
    }

    /// <summary>Where it goes; null when the window was closed without a choice.</summary>
    public DropDest? Result { get; private set; }

    protected override void OnShown(EventArgs e)
    {
        base.OnShown(e);
        Activate();
        _picker.FocusChosen();
    }

    protected override bool ProcessCmdKey(ref Message msg, Keys keyData)
    {
        if (keyData == Keys.Escape)
        {
            Result = null;
            DialogResult = DialogResult.Cancel;
            Close();
            return true;
        }
        // Enter goes to the button with the focus (not a default button of the window).
        if (keyData == Keys.Enter && _picker.FocusedDest is { } dest)
        {
            _picker.Press(dest);
            return true;
        }
        return base.ProcessCmdKey(ref msg, keyData);
    }

    /// <summary>Shows the window; the chosen place, or null (Esc, closed).</summary>
    public static DropDest? Ask(IWin32Window? owner, DropDest chosen, string? junkLabel, string what, int dpi)
    {
        using var form = new DestChoiceForm(chosen, junkLabel, what, dpi);
        return form.ShowDialog(owner) == DialogResult.OK ? form.Result : null;
    }
}
