namespace BasketDrop.App;

/// <summary>
/// [결과 보기] of '사진 위치 적기': the counts of this turn and the names of the photos it wrote, so the person at this PC can
/// open them. The names are only on this screen; they are not logged or sent.
/// </summary>
internal sealed class PhotoResultForm : Form
{
    public PhotoResultForm(string text)
    {
        Icon = AppIcon.ForWindow();
        Text = "사진 위치 적기";
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(620, 460);
        MinimizeBox = false;
        var box = new TextBox
        {
            Multiline = true, ReadOnly = true, WordWrap = false, ScrollBars = ScrollBars.Both, Dock = DockStyle.Fill,
            BackColor = SystemColors.Window, Text = text.Replace("\n", "\r\n"),
        };
        var close = new Button { Text = "닫기", AutoSize = true, DialogResult = DialogResult.Cancel };
        close.Click += (_, _) => Close();
        var buttons = new FlowLayoutPanel { Dock = DockStyle.Bottom, AutoSize = true, FlowDirection = FlowDirection.RightToLeft, Padding = new Padding(8) };
        buttons.Controls.Add(close);
        Controls.Add(box);
        Controls.Add(buttons);
        CancelButton = close;
        ActiveControl = close; // the text is not shown all selected
    }
}
