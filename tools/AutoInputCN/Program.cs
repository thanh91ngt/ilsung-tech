using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Drawing;

namespace AutoInputCN;

internal static class Program
{
    [STAThread]
    static void Main()
    {
        ApplicationConfiguration.Initialize();
        Application.Run(new MainForm());
    }
}

public sealed class MainForm : Form
{
    [DllImport("user32.dll")] private static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);
    [DllImport("user32.dll")] private static extern bool UnregisterHotKey(IntPtr hWnd, int id);
    [DllImport("user32.dll")] private static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
    private const int WM_HOTKEY = 0x0312;
    private const int HOTKEY_F8 = 1, HOTKEY_ESC = 2;
    private const byte VK_RETURN = 0x0D, VK_END = 0x23, VK_BACK = 0x08;
    private const uint KEYEVENTF_KEYUP = 0x0002;

    private readonly TextBox fileBox = new() { ReadOnly = true, Dock = DockStyle.Fill };
    private readonly NumericUpDown delayBox = new() { DecimalPlaces = 1, Increment = 0.5M, Minimum = 0, Maximum = 3600, Value = 4, Width = 120 };
    private readonly NumericUpDown processBox = new() { DecimalPlaces = 1, Increment = 0.1M, Minimum = 0, Maximum = 60, Value = 1.3M, Width = 120 };
    private readonly Label status = new() { Text = "Sẵn sàng", AutoSize = true, ForeColor = Color.SeaGreen, Font = new Font("Segoe UI", 10, FontStyle.Bold) };
    private readonly Label progressLabel = new() { Text = "0 / 0 CN", AutoSize = true };
    private readonly ProgressBar progress = new() { Dock = DockStyle.Fill, Height = 16 };
    private readonly TextBox log = new() { Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical, Dock = DockStyle.Fill, BackColor = Color.FromArgb(248,250,253), Font = new Font("Consolas", 9) };
    private readonly Button startButton = new() { Text = "▶  BẮT ĐẦU (F8)", AutoSize = true, Height = 40 };
    private readonly Button stopButton = new() { Text = "■  DỪNG (ESC)", AutoSize = true, Height = 40 };
    private List<string> codes = new();
    private CancellationTokenSource? cts;
    private bool armed, isRunning;
    private string settingsPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "AutoInputCN", "settings.json");

    public MainForm()
    {
        Text = "AutoInputCN | G-MES Automation";
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(760, 630);
        MinimumSize = new Size(700, 580);
        BackColor = Color.FromArgb(243,246,251);
        Font = new Font("Segoe UI", 9.5F);
        BuildUi();
        LoadSettings();
        startButton.Click += (_,_) => Arm();
        stopButton.Click += (_,_) => StopRun();
        FormClosing += (_,_) => { SaveSettings(); UnregisterHotKey(Handle, HOTKEY_F8); UnregisterHotKey(Handle, HOTKEY_ESC); cts?.Cancel(); };
        Shown += (_,_) => {
            if (!RegisterHotKey(Handle, HOTKEY_F8, 0, 0x77) || !RegisterHotKey(Handle, HOTKEY_ESC, 0, 0x1B))
                Log("Cảnh báo: không đăng ký được phím nóng toàn hệ thống.");
        };
    }

    private void BuildUi()
    {
        var outer = new TableLayoutPanel { Dock=DockStyle.Fill, Padding=new Padding(22), ColumnCount=1, RowCount=5 };
        outer.RowStyles.Add(new RowStyle(SizeType.Absolute, 82));
        outer.RowStyles.Add(new RowStyle(SizeType.Absolute, 105));
        outer.RowStyles.Add(new RowStyle(SizeType.Absolute, 125));
        outer.RowStyles.Add(new RowStyle(SizeType.Absolute, 145));
        outer.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        Controls.Add(outer);
        var header = new Panel { Dock=DockStyle.Fill, BackColor=Color.FromArgb(16,42,67), Padding=new Padding(20,12,20,8) };
        header.Controls.Add(new Label { Text="G-MES Automation  •  Windows Desktop — No Python", ForeColor=Color.FromArgb(200,214,229), Dock=DockStyle.Top });
        header.Controls.Add(new Label { Text="▣  AutoInputCN", ForeColor=Color.White, Font=new Font("Segoe UI",19,FontStyle.Bold), Dock=DockStyle.Top, Height=38 });
        outer.Controls.Add(header,0,0);

        var fileCard = Card("01  DANH SÁCH CN");
        var fileRow = new TableLayoutPanel { Dock=DockStyle.Top, Height=38, ColumnCount=2, Padding=new Padding(14,0,14,0) };
        fileRow.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,100)); fileRow.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute,110));
        fileRow.Controls.Add(fileBox,0,0);
        var choose = new Button { Text="Chọn file…", Dock=DockStyle.Fill };
        choose.Click += (_,_) => ChooseFile();
        fileRow.Controls.Add(choose,1,0); fileCard.Controls.Add(fileRow); outer.Controls.Add(fileCard,0,1);

        var settings = Card("02  THIẾT LẬP THỜI GIAN");
        var settingsRow = new FlowLayoutPanel { Dock=DockStyle.Top, Height=45, Padding=new Padding(14,0,0,0), WrapContents=false };
        settingsRow.Controls.Add(Field("Delay giữa các CN (giây)", delayBox));
        settingsRow.Controls.Add(Field("G-MES xử lý sau Enter (giây)", processBox));
        settings.Controls.Add(settingsRow);
        settings.Controls.Add(new Label { Text="Sau F8 chờ 4 giây. Mỗi CN: nhập → Enter → chờ xử lý → End → Backspace 64 lần.", Dock=DockStyle.Bottom, Height=28, ForeColor=Color.DimGray, Padding=new Padding(14,5,0,0) });
        outer.Controls.Add(settings,0,2);

        var control = Card("03  ĐIỀU KHIỂN & TIẾN ĐỘ");
        var ctlRow = new FlowLayoutPanel { Dock=DockStyle.Top, Height=48, Padding=new Padding(14,2,0,0), WrapContents=false };
        ctlRow.Controls.Add(status); ctlRow.Controls.Add(new Label { Text="     F8 Bắt đầu     •     ESC Dừng", AutoSize=true, ForeColor=Color.SlateGray, Padding=new Padding(12,2,0,0) });
        control.Controls.Add(ctlRow); control.Controls.Add(progress);
        progressLabel.Dock=DockStyle.Bottom; progressLabel.TextAlign=ContentAlignment.MiddleRight; progressLabel.Height=24; progressLabel.Padding=new Padding(0,0,14,0); control.Controls.Add(progressLabel);
        var buttons = new FlowLayoutPanel { Dock=DockStyle.Bottom, Height=46, Padding=new Padding(14,2,0,0) };
        buttons.Controls.Add(startButton); buttons.Controls.Add(stopButton); control.Controls.Add(buttons);
        outer.Controls.Add(control,0,3);
        var logCard = Card("04  NHẬT KÝ"); log.Dock=DockStyle.Fill; log.Margin=new Padding(12); logCard.Controls.Add(log); outer.Controls.Add(logCard,0,4);
        Log("Chọn file CN, thiết lập thời gian, click vào ô Scan trên G-MES rồi nhấn F8.");
    }

    private static Panel Card(string title)
    {
        var p = new Panel { Dock=DockStyle.Fill, BackColor=Color.White, Padding=new Padding(0,32,0,8), Margin=new Padding(0,0,0,10), BorderStyle=BorderStyle.FixedSingle };
        p.Controls.Add(new Label { Text=title, Dock=DockStyle.Top, Height=28, Font=new Font("Segoe UI",10,FontStyle.Bold), ForeColor=Color.FromArgb(21,34,56), Padding=new Padding(14,5,0,0) });
        return p;
    }
    private static Control Field(string name, Control input)
    {
        var p = new FlowLayoutPanel { FlowDirection=FlowDirection.TopDown, Width=260, Height=42, WrapContents=false };
        p.Controls.Add(new Label { Text=name, AutoSize=true, ForeColor=Color.DimGray }); p.Controls.Add(input); return p;
    }
    private void ChooseFile()
    {
        using var d = new OpenFileDialog { Filter="Danh sách CN (*.txt;*.csv)|*.txt;*.csv|Tất cả tệp (*.*)|*.*", Title="Chọn danh sách CN" };
        if (d.ShowDialog(this) != DialogResult.OK) return;
        try { codes=ReadCodes(d.FileName); fileBox.Text=d.FileName; Log($"Đã đọc {codes.Count} CN từ {Path.GetFileName(d.FileName)}."); SaveSettings(); }
        catch(Exception ex) { MessageBox.Show(this,ex.Message,"Lỗi đọc file",MessageBoxButtons.OK,MessageBoxIcon.Error); }
    }
    private static List<string> ReadCodes(string path) => File.ReadAllLines(path).Select(x=>x.Trim().Trim('"')).Where(x=>x.Length>0).ToList();
    private void Arm()
    {
        if(isRunning || armed) return;
        if(string.IsNullOrWhiteSpace(fileBox.Text) || !File.Exists(fileBox.Text)) { MessageBox.Show(this,"Vui lòng chọn file CN."); return; }
        try { codes=ReadCodes(fileBox.Text); } catch(Exception ex) { MessageBox.Show(this,ex.Message); return; }
        if(codes.Count==0) { MessageBox.Show(this,"File không có CN hợp lệ."); return; }
        SaveSettings(); armed=true; status.Text="Đang chờ F8"; status.ForeColor=Color.DarkGoldenrod;
        Log($"Sẵn sàng: {codes.Count} CN | Delay {delayBox.Value}s | G-MES {processBox.Value}s. Click ô Scan rồi nhấn F8.");
    }
    protected override void WndProc(ref Message m)
    {
        if(m.Msg==WM_HOTKEY) {
            int id=m.WParam.ToInt32();
            if(id==HOTKEY_ESC) StopRun();
            if(id==HOTKEY_F8 && armed && !isRunning) { armed=false; isRunning=true; cts=new CancellationTokenSource(); _=RunAsync(cts.Token); }
        }
        base.WndProc(ref m);
    }
    private async Task RunAsync(CancellationToken token)
    {
        int done=0;
        try {
            status.Text="Đếm ngược 4 giây"; Log("Đã nhận F8. Bắt đầu sau 4 giây.");
            await Task.Delay(4000,token);
            double delay=(double)delayBox.Value, process=(double)processBox.Value;
            for(int i=0;i<codes.Count;i++) {
                token.ThrowIfCancellationRequested(); SendText(codes[i]); Key(VK_RETURN);
                await Task.Delay(TimeSpan.FromSeconds(process),token);
                Key(VK_END); for(int k=0;k<64;k++) Key(VK_BACK);
                done=i+1; progress.Value=(int)Math.Round(done*100.0/codes.Count); progressLabel.Text=$"{done} / {codes.Count} CN";
                Log($"[{done}/{codes.Count}] Đã gửi: {codes[i]}");
                if(i<codes.Count-1) await Task.Delay(TimeSpan.FromSeconds(delay),token);
            }
            status.Text="Hoàn thành"; status.ForeColor=Color.SeaGreen; Log($"Đã input hết CN: {done}/{codes.Count}.");
            MessageBox.Show(this,$"Đã input hết CN.\nSố lượng: {done}","AutoInputCN",MessageBoxButtons.OK,MessageBoxIcon.Information);
        }
        catch(OperationCanceledException) { status.Text="Đã dừng"; status.ForeColor=Color.DarkGoldenrod; Log($"Đã dừng. Hoàn thành {done}/{codes.Count} CN."); }
        catch(Exception ex) { status.Text="Có lỗi"; status.ForeColor=Color.Firebrick; Log("LỖI: "+ex.Message); MessageBox.Show(this,ex.Message,"AutoInputCN",MessageBoxButtons.OK,MessageBoxIcon.Error); }
        finally { isRunning=false; cts?.Dispose(); cts=null; }
    }
    private static void SendText(string value)
    {
        foreach(char c in value) {
            if(c>127) throw new InvalidOperationException("CN có ký tự ngoài ASCII. Hãy dùng mã CN dạng chữ/số ASCII.");
            short scan=VkKeyScan(c); if(scan==-1) throw new InvalidOperationException($"Không thể nhập ký tự: {c}");
            byte vk=(byte)(scan&0xff), mods=(byte)((scan>>8)&0xff);
            if((mods&1)!=0) Key(0x10); if((mods&2)!=0) Key(0x11); if((mods&4)!=0) Key(0x12);
            Key(vk);
            if((mods&4)!=0) KeyUp(0x12); if((mods&2)!=0) KeyUp(0x11); if((mods&1)!=0) KeyUp(0x10);
            Thread.Sleep(10);
        }
    }
    [DllImport("user32.dll",CharSet=CharSet.Auto)] private static extern short VkKeyScan(char ch);
    private static void Key(byte vk) { keybd_event(vk,0,0,UIntPtr.Zero); keybd_event(vk,0,KEYEVENTF_KEYUP,UIntPtr.Zero); }
    private static void KeyUp(byte vk) => keybd_event(vk,0,KEYEVENTF_KEYUP,UIntPtr.Zero);
    private void StopRun()
    {
        if(armed) { armed=false; status.Text="Đã hủy chờ"; status.ForeColor=Color.DarkGoldenrod; Log("Đã hủy chế độ chờ."); }
        if(isRunning) cts?.Cancel();
    }
    private void Log(string s) { if(!log.IsDisposed) log.AppendText($"[{DateTime.Now:HH:mm:ss}] {s}{Environment.NewLine}"); }
    private void LoadSettings()
    {
        try {
            if(!File.Exists(settingsPath)) return;
            using var doc=JsonDocument.Parse(File.ReadAllText(settingsPath)); var r=doc.RootElement;
            if(r.TryGetProperty("file",out var f)) fileBox.Text=f.GetString()??"";
            if(r.TryGetProperty("delay",out var d)) delayBox.Value=Math.Clamp(d.GetDecimal(),delayBox.Minimum,delayBox.Maximum);
            if(r.TryGetProperty("process",out var p)) processBox.Value=Math.Clamp(p.GetDecimal(),processBox.Minimum,processBox.Maximum);
        } catch { }
    }
    private void SaveSettings()
    {
        try {
            Directory.CreateDirectory(Path.GetDirectoryName(settingsPath)!);
            File.WriteAllText(settingsPath,JsonSerializer.Serialize(new { file=fileBox.Text, delay=delayBox.Value, process=processBox.Value },new JsonSerializerOptions{WriteIndented=true}));
        } catch { }
    }
}
