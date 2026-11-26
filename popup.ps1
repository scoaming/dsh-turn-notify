param(
  [Parameter(Mandatory=$true)][string]$Payload
)

# Turn-notify desktop popup (WinForms, always-on-top, bottom-right).
#
# Why WinForms and not WPF: WPF's first Window construction hangs when this script is
# launched as a detached child process with its own console (measured on this machine:
# the process sits in Window::new forever), while WinForms windows come up in ~150 ms.
#
# Why a real window at all (instead of an in-app overlay or a toast): a top-level
# always-on-top window is the only surface that survives a minimized / covered DSH
# window and ignores Windows Focus Assist (do-not-disturb).
#
# All user-visible text arrives base64-encoded (UTF-8) so this file stays pure ASCII and
# PowerShell 5.1 never mis-decodes non-Latin labels.

$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

public static class PopupNative {
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr lp);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern int GetWindowTextW(IntPtr h, StringBuilder sb, int n);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();

  public struct RECT { public int L, T, R, B; }
  delegate bool EnumProc(IntPtr h, IntPtr lp);

  // Heights of other live popups carrying the same marker, so a new card stacks above them.
  public static List<int> ExistingPopupHeights() {
    var heights = new List<int>();
    EnumWindows((h, lp) => {
      if (!IsWindowVisible(h)) return true;
      var sb = new StringBuilder(256);
      GetWindowTextW(h, sb, 256);
      if (sb.ToString() == "dsh-turn-notify-popup") {
        RECT r;
        if (GetWindowRect(h, out r)) heights.Add(r.B - r.T);
      }
      return true;
    }, IntPtr.Zero);
    return heights;
  }
}

public class ToastForm : Form {
  public ToastForm() {
    SetStyle(ControlStyles.OptimizedDoubleBuffer | ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint, true);
  }
  // Show without stealing focus from whatever the user is typing into.
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams {
    get {
      CreateParams cp = base.CreateParams;
      cp.ExStyle |= 0x00000008;  // WS_EX_TOPMOST
      cp.ExStyle |= 0x00000080;  // WS_EX_TOOLWINDOW (no alt-tab entry)
      return cp;
    }
  }
}
'@

[void][PopupNative]::SetProcessDPIAware()

$decoded = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($Payload))
$data = $decoded | ConvertFrom-Json

$badge   = if ($data.badge)   { [string]$data.badge }   else { '' }
$title   = if ($data.title)   { [string]$data.title }   else { '' }
$body    = if ($data.body)    { [string]$data.body }    else { '' }
$button  = if ($data.button)  { [string]$data.button }  else { 'OK' }
$tone    = if ($data.tone)    { [string]$data.tone }    else { 'done' }
$timeout = if ($data.timeout -and [int]$data.timeout -gt 5) { [int]$data.timeout } else { 45 }
$margin  = if ($data.offsetY) { [int]$data.offsetY }    else { 24 }

switch ($tone) {
  'error' { $accent = [System.Drawing.Color]::FromArgb(255, 107, 107) }
  'ask'   { $accent = [System.Drawing.Color]::FromArgb(255, 176, 32) }
  default { $accent = [System.Drawing.Color]::FromArgb(76, 154, 255) }
}

# --- scale (the process is DPI aware, so read the real DPI)
$probe = New-Object System.Drawing.Bitmap 1, 1
$g = [System.Drawing.Graphics]::FromImage($probe)
$scale = [double]$g.DpiX / 96.0
$g.Dispose(); $probe.Dispose()
function S([double]$v) { return [int][Math]::Round($v * $scale) }

$cardW   = S 420
$padX    = S 18
$padY    = S 16
$radius  = S 14
$innerW  = $cardW - 2 * $padX

$fontBadge = New-Object System.Drawing.Font 'Microsoft YaHei UI', (S 8.5), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
$fontTitle = New-Object System.Drawing.Font 'Microsoft YaHei UI', (S 15), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
$fontBody  = New-Object System.Drawing.Font 'Microsoft YaHei UI', (S 12.5), ([System.Drawing.FontStyle]::Regular), ([System.Drawing.GraphicsUnit]::Pixel)
$fontBtn   = New-Object System.Drawing.Font 'Microsoft YaHei UI', (S 12), ([System.Drawing.FontStyle]::Regular), ([System.Drawing.GraphicsUnit]::Pixel)
$fontClose = New-Object System.Drawing.Font 'Segoe UI', (S 13), ([System.Drawing.FontStyle]::Regular), ([System.Drawing.GraphicsUnit]::Pixel)

$flagWrap = [System.Windows.Forms.TextFormatFlags]::WordBreak -bor [System.Windows.Forms.TextFormatFlags]::NoPadding
$flagNoWrap = [System.Windows.Forms.TextFormatFlags]::SingleLine -bor [System.Windows.Forms.TextFormatFlags]::NoPadding

$badgeSize = [System.Windows.Forms.TextRenderer]::MeasureText($badge, $fontBadge, (New-Object System.Drawing.Size 400, 40), $flagNoWrap)
$titleSize = [System.Windows.Forms.TextRenderer]::MeasureText($title, $fontTitle, (New-Object System.Drawing.Size $innerW, 10000), $flagWrap)
$bodySize  = [System.Windows.Forms.TextRenderer]::MeasureText($body, $fontBody, (New-Object System.Drawing.Size $innerW, 10000), $flagWrap)

$headH   = [Math]::Max($badgeSize.Height, (S 18))
$titleH  = $titleSize.Height + (S 10)
$bodyH   = if ($body -ne '') { $bodySize.Height + (S 6) } else { 0 }
$btnH    = S 30
$btnW    = [Math]::Max((S 74), ($badgeSize.Width * 0 + (S 74)))
$btnTextW = [System.Windows.Forms.TextRenderer]::MeasureText($button, $fontBtn, (New-Object System.Drawing.Size 4000, 40), $flagNoWrap).Width
$btnW    = $btnTextW + (S 30)
$footH   = $btnH + (S 14)
$cardH   = $padY + $headH + $titleH + $bodyH + $footH + $padY

$form = New-Object ToastForm
$form.FormBorderStyle = 'None'
$form.StartPosition = 'Manual'
$form.ClientSize = New-Object System.Drawing.Size $cardW, $cardH
$form.BackColor = [System.Drawing.Color]::FromArgb(27, 28, 31)
$form.Text = 'dsh-turn-notify-popup'
$form.ShowInTaskbar = $false
$form.TopMost = $true

# Rounded corners.
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$d = 2 * $radius
$path.AddArc(0, 0, $d, $d, 180, 90)
$path.AddArc($cardW - $d - 1, 0, $d, $d, 270, 90)
$path.AddArc($cardW - $d - 1, $cardH - $d - 1, $d, $d, 0, 90)
$path.AddArc(0, $cardH - $d - 1, $d, $d, 90, 90)
$path.CloseFigure()
$form.Region = New-Object System.Drawing.Region $path

$brushBg      = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(27, 28, 31))
$brushBorder  = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(51, 54, 63)), 1
$brushAccent  = New-Object System.Drawing.SolidBrush $accent
$brushInk     = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(242, 243, 245))
$brushSoft    = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(185, 190, 201))
$brushFaint   = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(138, 143, 154))
$btnBg        = [System.Drawing.Color]::FromArgb(42, 45, 51)
$btnBgHover   = [System.Drawing.Color]::FromArgb(58, 62, 70)
$brushBtn     = New-Object System.Drawing.SolidBrush $btnBg
$penAccent    = New-Object System.Drawing.Pen $accent, (S 2)

$state = @{ hoverBtn = $false; hoverClose = $false; left = 0 }
$btnRect = New-Object System.Drawing.Rectangle ($cardW - $padX - $btnW), ($cardH - $padY - $btnH), $btnW, $btnH
$closeRect = New-Object System.Drawing.Rectangle ($cardW - $padX - (S 18)), $padY, (S 18), (S 18)

$script:closing = $false

function Activate-Dsh {
  try {
    foreach ($p in [System.Diagnostics.Process]::GetProcessesByName('DeepSeek Harness')) {
      if ($p.MainWindowHandle -ne [IntPtr]::Zero) {
        [void][PopupNative]::ShowWindow($p.MainWindowHandle, 9)
        [void][PopupNative]::SetForegroundWindow($p.MainWindowHandle)
        break
      }
    }
  } catch { }
}

function Close-Popup {
  if ($script:closing) { return }
  $script:closing = $true
  try { $form.Close() } catch { }
}

function Draw-Card($sender, $e) {
  $gr = $e.Graphics
  $gr.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $gr.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit

  $gr.FillPath($brushBg, $path)
  $gr.DrawPath($brushBorder, $path)

  # accent dot + badge
  $cy = $padY + [int]($headH / 2)
  $gr.FillEllipse($brushAccent, ($padX), ($cy - (S 4)), (S 8), (S 8))
  if ($badge -ne '') {
    $r = New-Object System.Drawing.Rectangle ($padX + (S 14)), $padY, ($innerW - (S 20)), $headH
    [System.Windows.Forms.TextRenderer]::DrawText($gr, $badge, $fontBadge, $r, $accent, $flagNoWrap)
  }

  # close
  $cColor = if ($state.hoverClose) { $brushInk.Color } else { $brushFaint.Color }
  [System.Windows.Forms.TextRenderer]::DrawText($gr, [string][char]0x00D7, $fontClose, $closeRect, $cColor, $flagNoWrap)

  # title
  $titleRect = New-Object System.Drawing.Rectangle $padX, ($padY + $headH + (S 4)), $innerW, $titleSize.Height
  [System.Windows.Forms.TextRenderer]::DrawText($gr, $title, $fontTitle, $titleRect, $brushInk.Color, $flagWrap)

  # body
  if ($body -ne '') {
    $bodyRect = New-Object System.Drawing.Rectangle $padX, ($titleRect.Bottom + (S 6)), $innerW, $bodySize.Height
    [System.Windows.Forms.TextRenderer]::DrawText($gr, $body, $fontBody, $bodyRect, $brushSoft.Color, $flagWrap)
  }

  # button
  $bBg = if ($state.hoverBtn) { New-Object System.Drawing.SolidBrush $btnBgHover } else { $brushBtn }
  $bPath = New-Object System.Drawing.Drawing2D.GraphicsPath
  $br = S 8; $bd = 2 * $br
  $bPath.AddArc($btnRect.X, $btnRect.Y, $bd, $bd, 180, 90)
  $bPath.AddArc($btnRect.Right - $bd - 1, $btnRect.Y, $bd, $bd, 270, 90)
  $bPath.AddArc($btnRect.Right - $bd - 1, $btnRect.Bottom - $bd - 1, $bd, $bd, 0, 90)
  $bPath.AddArc($btnRect.X, $btnRect.Bottom - $bd - 1, $bd, $bd, 90, 90)
  $bPath.CloseFigure()
  $gr.FillPath($bBg, $bPath)
  [System.Windows.Forms.TextRenderer]::DrawText($gr, $button, $fontBtn, $btnRect, $brushInk.Color,
    ([System.Windows.Forms.TextFormatFlags]::HorizontalCenter -bor [System.Windows.Forms.TextFormatFlags]::VerticalCenter))
  $bPath.Dispose()
}

$form.Add_Paint({ param($s, $e) Draw-Card $s $e })
$form.Add_MouseMove({
  param($s, $e)
  $state.hoverBtn = $btnRect.Contains($e.Location)
  $state.hoverClose = $closeRect.Contains($e.Location)
  $s.Cursor = if ($state.hoverBtn -or $state.hoverClose) { [System.Windows.Forms.Cursors]::Hand } else { [System.Windows.Forms.Cursors]::Hand }
  $s.Invalidate()
})
$form.Add_MouseLeave({ param($s, $e) $state.hoverBtn = $false; $state.hoverClose = $false; $s.Invalidate() })
$form.Add_MouseClick({
  param($s, $e)
  if ($closeRect.Contains($e.Location) -or $btnRect.Contains($e.Location)) { Close-Popup; return }
  Activate-Dsh
  Close-Popup
})

# stack above sibling popups already on screen
$stackH = 0
try { foreach ($h in [PopupNative]::ExistingPopupHeights()) { $stackH += $h + (S 12) } } catch { }
$wa = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$form.Left = $wa.Right - $cardW - $margin
$form.Top  = $wa.Bottom - $cardH - $margin - $stackH

$form.Opacity = 0.0
$form.Add_Shown({
  # quick fade in
  for ($i = 0; $i -le 10; $i++) { $form.Opacity = 0.97 * $i / 10; $form.Refresh(); Start-Sleep -Milliseconds 18 }
  $form.Opacity = 0.97
})

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = $timeout * 1000
$timer.Add_Tick({ $timer.Stop(); Close-Popup })
$timer.Start()

$form.Add_MouseEnter({ }) # no-op keeps handler list symmetric

[void]$form.Show()
[System.Windows.Forms.Application]::Run($form)

