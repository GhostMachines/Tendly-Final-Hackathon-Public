param(
  [string]$SourceDirectory = 'C:\Users\Levi\Downloads',
  [string]$ProjectRoot = (Split-Path -Parent $PSScriptRoot)
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

if (-not ('TendliAssetProcessor' -as [type])) {
  Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class TendliAssetProcessor
{
    private static Bitmap ToArgb(Bitmap source)
    {
        var result = new Bitmap(source.Width, source.Height, PixelFormat.Format32bppArgb);
        using (var graphics = Graphics.FromImage(result))
        {
            graphics.DrawImageUnscaled(source, 0, 0);
        }
        return result;
    }

    private static bool IsBackground(byte blue, byte green, byte red)
    {
        int max = Math.Max(red, Math.Max(green, blue));
        int min = Math.Min(red, Math.Min(green, blue));
        // The mascot body is also cream. Only remove the much more neutral,
        // edge-connected backdrop so the warm/yellow body remains untouched.
        // The supplied backdrop is warm (red is at least as strong as blue).
        // Requiring that warm bias prevents pale lavender companions from
        // being mistaken for background near their softly lit edges.
        // The paper backdrop is warm-neutral (red leads green and blue).
        // Requiring that ordering prevents pale mint artwork, especially the
        // Ripple egg highlight, from being flood-filled as background.
        return red > 224 && green > 218 && blue > 202 && red >= green && red >= blue + 2 && (max - min) < 29;
    }

    public static Bitmap RemoveEdgeBackground(Bitmap source)
    {
        var image = ToArgb(source);
        var rect = new Rectangle(0, 0, image.Width, image.Height);
        var data = image.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        int stride = Math.Abs(data.Stride);
        byte[] pixels = new byte[stride * image.Height];
        Marshal.Copy(data.Scan0, pixels, 0, pixels.Length);

        int width = image.Width;
        int height = image.Height;
        bool[] removed = new bool[width * height];
        var queue = new Queue<int>();

        Action<int, int> seed = (x, y) => {
            int position = y * stride + x * 4;
            int index = y * width + x;
            if (!removed[index] && IsBackground(pixels[position], pixels[position + 1], pixels[position + 2]))
            {
                removed[index] = true;
                queue.Enqueue(index);
            }
        };

        for (int x = 0; x < width; x++) { seed(x, 0); seed(x, height - 1); }
        for (int y = 1; y < height - 1; y++) { seed(0, y); seed(width - 1, y); }

        while (queue.Count > 0)
        {
            int index = queue.Dequeue();
            int x = index % width;
            int y = index / width;
            if (x > 0) seed(x - 1, y);
            if (x + 1 < width) seed(x + 1, y);
            if (y > 0) seed(x, y - 1);
            if (y + 1 < height) seed(x, y + 1);
        }

        for (int y = 0; y < height; y++)
        {
            for (int x = 0; x < width; x++)
            {
                if (!removed[y * width + x]) continue;
                int position = y * stride + x * 4;
                pixels[position] = 0;
                pixels[position + 1] = 0;
                pixels[position + 2] = 0;
                pixels[position + 3] = 0;
            }
        }

        Marshal.Copy(pixels, 0, data.Scan0, pixels.Length);
        image.UnlockBits(data);
        return image;
    }

    public static Bitmap KeepLargestComponent(Bitmap source)
    {
        var image = ToArgb(source);
        var rect = new Rectangle(0, 0, image.Width, image.Height);
        var data = image.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
        int stride = Math.Abs(data.Stride);
        byte[] pixels = new byte[stride * image.Height];
        Marshal.Copy(data.Scan0, pixels, 0, pixels.Length);

        int width = image.Width;
        int height = image.Height;
        bool[] visited = new bool[width * height];
        List<int> largest = new List<int>();
        var queue = new Queue<int>();

        for (int start = 0; start < width * height; start++)
        {
            if (visited[start]) continue;
            visited[start] = true;
            int sx = start % width;
            int sy = start / width;
            if (pixels[sy * stride + sx * 4 + 3] < 12) continue;

            var component = new List<int>();
            queue.Enqueue(start);
            while (queue.Count > 0)
            {
                int index = queue.Dequeue();
                component.Add(index);
                int x = index % width;
                int y = index / width;
                int[] neighbors = { index - 1, index + 1, index - width, index + width };
                for (int n = 0; n < neighbors.Length; n++)
                {
                    int next = neighbors[n];
                    if (next < 0 || next >= width * height || visited[next]) continue;
                    int nx = next % width;
                    int ny = next / width;
                    if (Math.Abs(nx - x) + Math.Abs(ny - y) != 1) continue;
                    visited[next] = true;
                    if (pixels[ny * stride + nx * 4 + 3] >= 12) queue.Enqueue(next);
                }
            }
            if (component.Count > largest.Count) largest = component;
        }

        bool[] keep = new bool[width * height];
        foreach (int index in largest) keep[index] = true;
        for (int y = 0; y < height; y++)
        {
            for (int x = 0; x < width; x++)
            {
                if (!keep[y * width + x])
                {
                    int position = y * stride + x * 4;
                    pixels[position] = 0;
                    pixels[position + 1] = 0;
                    pixels[position + 2] = 0;
                    pixels[position + 3] = 0;
                }
            }
        }

        Marshal.Copy(pixels, 0, data.Scan0, pixels.Length);
        image.UnlockBits(data);
        return image;
    }

    public static Bitmap Crop(Bitmap source, Rectangle crop)
    {
        var safe = Rectangle.Intersect(new Rectangle(0, 0, source.Width, source.Height), crop);
        var result = new Bitmap(safe.Width, safe.Height, PixelFormat.Format32bppArgb);
        using (var graphics = Graphics.FromImage(result))
        {
            graphics.DrawImage(source, new Rectangle(0, 0, safe.Width, safe.Height), safe, GraphicsUnit.Pixel);
        }
        return result;
    }

    private static Rectangle FindAlphaBounds(Bitmap source)
    {
        var image = ToArgb(source);
        var rect = new Rectangle(0, 0, image.Width, image.Height);
        var data = image.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        int stride = Math.Abs(data.Stride);
        byte[] pixels = new byte[stride * image.Height];
        Marshal.Copy(data.Scan0, pixels, 0, pixels.Length);
        image.UnlockBits(data);
        image.Dispose();

        int minX = source.Width, minY = source.Height, maxX = -1, maxY = -1;
        for (int y = 0; y < source.Height; y++)
        {
            for (int x = 0; x < source.Width; x++)
            {
                if (pixels[y * stride + x * 4 + 3] < 12) continue;
                minX = Math.Min(minX, x); maxX = Math.Max(maxX, x);
                minY = Math.Min(minY, y); maxY = Math.Max(maxY, y);
            }
        }
        return maxX < minX ? rect : Rectangle.FromLTRB(minX, minY, maxX + 1, maxY + 1);
    }

    public static Bitmap Normalize(Bitmap source, int canvasSize, int padding)
    {
        Rectangle bounds = FindAlphaBounds(source);
        int available = canvasSize - padding * 2;
        double scale = Math.Min((double)available / bounds.Width, (double)available / bounds.Height);
        int drawWidth = Math.Max(1, (int)Math.Round(bounds.Width * scale));
        int drawHeight = Math.Max(1, (int)Math.Round(bounds.Height * scale));
        int x = (canvasSize - drawWidth) / 2;
        int y = canvasSize - padding - drawHeight;

        var result = new Bitmap(canvasSize, canvasSize, PixelFormat.Format32bppArgb);
        using (var graphics = Graphics.FromImage(result))
        {
            graphics.Clear(Color.Transparent);
            graphics.CompositingMode = CompositingMode.SourceCopy;
            graphics.CompositingQuality = CompositingQuality.HighQuality;
            graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
            graphics.PixelOffsetMode = PixelOffsetMode.HighQuality;
            graphics.SmoothingMode = SmoothingMode.HighQuality;
            graphics.DrawImage(source, new Rectangle(x, y, drawWidth, drawHeight), bounds, GraphicsUnit.Pixel);
        }
        return result;
    }

    public static void Build(string sourcePath, string outputPath, Rectangle crop, bool useCrop, bool removeBackground, int padding)
    {
        using (var loaded = new Bitmap(sourcePath))
        using (var cropped = useCrop ? Crop(loaded, crop) : ToArgb(loaded))
        using (var isolated = removeBackground ? RemoveEdgeBackground(cropped) : ToArgb(cropped))
        using (var cleaned = removeBackground ? KeepLargestComponent(isolated) : ToArgb(isolated))
        using (var normalized = Normalize(cleaned, 640, padding))
        {
            normalized.Save(outputPath, ImageFormat.Png);
        }
    }

    public static void BuildComposite(string sourcePath, string outputPath, Rectangle crop, bool removeBackground, int padding)
    {
        using (var loaded = new Bitmap(sourcePath))
        using (var cropped = Crop(loaded, crop))
        using (var isolated = removeBackground ? RemoveEdgeBackground(cropped) : ToArgb(cropped))
        using (var normalized = Normalize(isolated, 640, padding))
        {
            normalized.Save(outputPath, ImageFormat.Png);
        }
    }
}
'@
}

$assetRoot = Join-Path $ProjectRoot 'src\assets'
$mascotRoot = Join-Path $assetRoot 'mascot'
$growthRoot = Join-Path $assetRoot 'growth'
$rewardRoot = Join-Path $assetRoot 'rewards'
$brandRoot = Join-Path $assetRoot 'brand'
$originalRoot = Join-Path $assetRoot 'originals'
New-Item -ItemType Directory -Path $mascotRoot, $growthRoot, $rewardRoot, $brandRoot, $originalRoot -Force | Out-Null
@('pet2', 'pet3', 'pet4', 'pet5') | ForEach-Object {
  New-Item -ItemType Directory -Path (Join-Path $mascotRoot $_) -Force | Out-Null
}
@('tendli', 'ripple', 'maple', 'sprout', 'puff') | ForEach-Object {
  New-Item -ItemType Directory -Path (Join-Path $growthRoot $_) -Force | Out-Null
}

$sourceFiles = @(
  'Generiertes Bild 1.png',
  'Tendli_Food.png',
  'Tendli_Coin.png',
  'Tenldi_Coins_Stack.png',
  'Tendli_Mascot_Eyes_Left.png',
  'Tendli_Mascot_Eyes_Closed.png',
  'Tendli_Mascot-removebg-preview.png',
  'Tendli_Mascot_Emotions.png',
  'Tendli_Mascot.png',
  'Tendli_Mascot_Pet2.png',
  'Tendli_Mascot_Pet3.png',
  'Tendli_Mascot_Pet4.png',
  'Tendli_Mascot_Pet4_Emotions.png',
  'Generiertes Bild 1 (4).png',
  'Tendli_Mascot_Pet5.png',
  'Tendli_Mascot_Pet5_Emotions.png',
  'Tendli_Mascot_Pet5_Eyes_Closed.png',
  'Tendli_Growth_Stages_Eyes_Closed.png',
  'Tendli_Pet4_Growth_Emotions.png',
  'Tendli_Pet5_Growth_Emotions.png',
  'Tendli_Pet1_Growth_Emotions.png',
  'Tendli_Growth_Stages_Official.png',
  'Tendli_Pets_Eggs.png',
  'Generiertes Bild 1 (5).png',
  'Generiertes Bild 1 (6).png',
  'Generiertes Bild 1 (7).png',
  'Generiertes Bild 1 (8).png',
  'Generiertes Bild 1 (9).png',
  'Generiertes Bild 1 (10).png'
)

foreach ($name in $sourceFiles) {
  $source = Join-Path $SourceDirectory $name
  if (-not (Test-Path -LiteralPath $source)) { throw "Missing Tendli asset: $source" }
  Copy-Item -LiteralPath $source -Destination (Join-Path $originalRoot $name) -Force
}

function Build-Asset {
  param(
    [string]$Source,
    [string]$Destination,
    [System.Drawing.Rectangle]$Crop = [System.Drawing.Rectangle]::Empty,
    [bool]$RemoveBackground = $true,
    [int]$Padding = 34
  )
  $sourcePath = Join-Path $SourceDirectory $Source
  $outputPath = Join-Path $ProjectRoot $Destination
  [TendliAssetProcessor]::Build($sourcePath, $outputPath, $Crop, -not $Crop.IsEmpty, $RemoveBackground, $Padding)
  Write-Output "Built $Destination"
}

function Build-CompositeAsset {
  param(
    [string]$Source,
    [string]$Destination,
    [System.Drawing.Rectangle]$Crop,
    [bool]$RemoveBackground = $true,
    [int]$Padding = 34
  )
  $sourcePath = Join-Path $SourceDirectory $Source
  $outputPath = Join-Path $ProjectRoot $Destination
  [TendliAssetProcessor]::BuildComposite($sourcePath, $outputPath, $Crop, $RemoveBackground, $Padding)
  Write-Output "Built $Destination"
}

# Aligned idle-animation frames.
Build-Asset 'Tendli_Mascot-removebg-preview.png' 'src\assets\mascot\idle.png' -RemoveBackground $false -Padding 42
Build-Asset 'Tendli_Mascot_Eyes_Left.png' 'src\assets\mascot\look-left.png' -Padding 42
Build-Asset 'Generiertes Bild 1.png' 'src\assets\mascot\look-right.png' -Padding 42
Build-Asset 'Tendli_Mascot_Eyes_Closed.png' 'src\assets\mascot\blink.png' -Padding 42

# Six labeled emotion panels, cropped before the captions and normalized.
Build-Asset 'Tendli_Mascot_Emotions.png' 'src\assets\mascot\emotion-idle.png' ([Drawing.Rectangle]::new(105, 42, 350, 308)) -Padding 34
Build-Asset 'Tendli_Mascot_Emotions.png' 'src\assets\mascot\emotion-hungry.png' ([Drawing.Rectangle]::new(530, 42, 350, 308)) -Padding 34
Build-Asset 'Tendli_Mascot_Emotions.png' 'src\assets\mascot\emotion-happy.png' ([Drawing.Rectangle]::new(950, 42, 355, 308)) -Padding 34
Build-Asset 'Tendli_Mascot_Emotions.png' 'src\assets\mascot\emotion-celebrate.png' ([Drawing.Rectangle]::new(95, 385, 370, 315)) -Padding 25
Build-Asset 'Tendli_Mascot_Emotions.png' 'src\assets\mascot\emotion-sleepy.png' ([Drawing.Rectangle]::new(530, 385, 350, 315)) -Padding 34
Build-Asset 'Tendli_Mascot_Emotions.png' 'src\assets\mascot\emotion-sad.png' ([Drawing.Rectangle]::new(950, 385, 355, 315)) -Padding 34

# New companion collection. Pet 2 and Pet 3 are preview-only until their
# animation sets are available. Pet 4 and Pet 5 ship with four mood panels
# plus a dedicated closed-eye blink frame.
Build-Asset 'Tendli_Mascot_Pet2.png' 'src\assets\mascot\pet2\idle.png' -Padding 38
# Puff's brightest lavender highlights intentionally sit very close to the
# warm backdrop. Preserve that artwork and feather its tight crop in CSS
# instead of chroma-keying away parts of the cloud silhouette.
Build-Asset 'Tendli_Mascot_Pet3.png' 'src\assets\mascot\pet3\idle.png' ([Drawing.Rectangle]::new(340, 70, 728, 650)) -RemoveBackground $false -Padding 38

Build-Asset 'Tendli_Mascot_Pet4.png' 'src\assets\mascot\pet4\idle.png' -Padding 38
Build-Asset 'Generiertes Bild 1 (4).png' 'src\assets\mascot\pet4\blink.png' -Padding 38
Build-Asset 'Tendli_Mascot_Pet4_Emotions.png' 'src\assets\mascot\pet4\emotion-idle.png' ([Drawing.Rectangle]::new(0, 0, 352, 768)) -Padding 38
Build-Asset 'Tendli_Mascot_Pet4_Emotions.png' 'src\assets\mascot\pet4\emotion-hungry.png' ([Drawing.Rectangle]::new(352, 0, 352, 768)) -Padding 38
Build-Asset 'Tendli_Mascot_Pet4_Emotions.png' 'src\assets\mascot\pet4\emotion-happy.png' ([Drawing.Rectangle]::new(704, 0, 352, 768)) -Padding 38
Build-Asset 'Tendli_Mascot_Pet4_Emotions.png' 'src\assets\mascot\pet4\emotion-sleepy.png' ([Drawing.Rectangle]::new(1056, 0, 352, 768)) -Padding 38

Build-Asset 'Tendli_Mascot_Pet5.png' 'src\assets\mascot\pet5\idle.png' -Padding 38
Build-Asset 'Tendli_Mascot_Pet5_Eyes_Closed.png' 'src\assets\mascot\pet5\blink.png' -Padding 38
Build-Asset 'Tendli_Mascot_Pet5_Emotions.png' 'src\assets\mascot\pet5\emotion-idle.png' ([Drawing.Rectangle]::new(0, 0, 543, 724)) -Padding 38
Build-Asset 'Tendli_Mascot_Pet5_Emotions.png' 'src\assets\mascot\pet5\emotion-hungry.png' ([Drawing.Rectangle]::new(543, 0, 543, 724)) -Padding 38
Build-Asset 'Tendli_Mascot_Pet5_Emotions.png' 'src\assets\mascot\pet5\emotion-happy.png' ([Drawing.Rectangle]::new(1086, 0, 543, 724)) -Padding 38
Build-Asset 'Tendli_Mascot_Pet5_Emotions.png' 'src\assets\mascot\pet5\emotion-sleepy.png' ([Drawing.Rectangle]::new(1629, 0, 543, 724)) -Padding 38

# Egg and three-stage growth collection. Both stage sheets use an exact 3x3
# grid (418px cells); each mood sheet uses a 4x3 grid (362px cells), and the
# egg sheet uses three 724px cells.
$growthPets = @(
  @{ Id = 'tendli'; Row = 0; Emotion = 'Tendli_Pet1_Growth_Emotions.png'; EggCrop = [Drawing.Rectangle]::new(0, 0, 724, 724) },
  @{ Id = 'maple'; Row = 1; Emotion = 'Tendli_Pet5_Growth_Emotions.png'; EggCrop = [Drawing.Rectangle]::new(650, 0, 724, 724) },
  # Ripple's fins cross the equal-third boundary in the supplied 2048px
  # sheet. Start the crop farther left so the full silhouette is preserved.
  @{ Id = 'ripple'; Row = 2; Emotion = 'Tendli_Pet4_Growth_Emotions.png'; EggCrop = [Drawing.Rectangle]::new(1210, 0, 838, 724) }
)

foreach ($pet in $growthPets) {
  Build-Asset 'Tendli_Pets_Eggs.png' "src\assets\growth\$($pet.Id)\egg.png" $pet.EggCrop -Padding 46
  for ($crack = 0; $crack -lt 3; $crack++) {
    Build-Asset 'Generiertes Bild 1 (5).png' "src\assets\growth\$($pet.Id)\egg-crack-$($crack + 1).png" ([Drawing.Rectangle]::new($crack * 418, $pet.Row * 418, 418, 418)) -Padding 38
  }
  for ($stage = 0; $stage -lt 3; $stage++) {
    Build-Asset 'Tendli_Growth_Stages_Official.png' "src\assets\growth\$($pet.Id)\stage-$stage-idle.png" ([Drawing.Rectangle]::new($stage * 418, $pet.Row * 418, 418, 418)) -Padding 40
    Build-Asset 'Tendli_Growth_Stages_Eyes_Closed.png' "src\assets\growth\$($pet.Id)\stage-$stage-blink.png" ([Drawing.Rectangle]::new($stage * 418, $pet.Row * 418, 418, 418)) -Padding 40
    Build-Asset $pet.Emotion "src\assets\growth\$($pet.Id)\stage-$stage-hungry.png" ([Drawing.Rectangle]::new(362, $stage * 362, 362, 362)) -Padding 40
    Build-Asset $pet.Emotion "src\assets\growth\$($pet.Id)\stage-$stage-happy.png" ([Drawing.Rectangle]::new(724, $stage * 362, 362, 362)) -Padding 40
    Build-Asset $pet.Emotion "src\assets\growth\$($pet.Id)\stage-$stage-sleepy.png" ([Drawing.Rectangle]::new(1086, $stage * 362, 362, 362)) -Padding 40
  }
}

# A 5 x 3 sheet of celebratory jump poses. The source is 1619 x 971,
# so the final column/row intentionally absorbs the one-pixel remainder.
$jumpPets = @('tendli', 'maple', 'ripple', 'puff', 'sprout')
for ($column = 0; $column -lt $jumpPets.Count; $column++) {
  $left = [int][Math]::Floor($column * 1619 / 5)
  $right = [int][Math]::Floor(($column + 1) * 1619 / 5)
  for ($stage = 0; $stage -lt 3; $stage++) {
    $top = [int][Math]::Floor($stage * 971 / 3)
    $bottom = [int][Math]::Floor(($stage + 1) * 971 / 3)
    Build-Asset 'Generiertes Bild 1 (9).png' "src\assets\growth\$($jumpPets[$column])\stage-$stage-jump.png" ([Drawing.Rectangle]::new($left, $top, $right - $left, $bottom - $top)) -Padding 30
  }
}

# Keep all disconnected footprint pairs, while cropping away the large circle
# that appears lower in the supplied illustration.
Build-CompositeAsset 'Generiertes Bild 1 (10).png' 'src\assets\brand\runaway-footsteps.png' ([Drawing.Rectangle]::new(350, 100, 370, 920)) -Padding 20

# Preview-only eggs for the companions whose growth/emotion sheets are not
# available yet. These remain visible but locked in both egg pickers.
Build-Asset 'Generiertes Bild 1 (7).png' 'src\assets\growth\puff\egg.png' ([Drawing.Rectangle]::new(0, 0, 864, 864)) -Padding 46
Build-Asset 'Generiertes Bild 1 (7).png' 'src\assets\growth\sprout\egg.png' ([Drawing.Rectangle]::new(864, 0, 864, 864)) -Padding 46

# Entrant-supplied brand and five-companion welcome artwork.
Build-Asset 'Generiertes Bild 1 (8).png' 'src\assets\brand\logo.png' -Padding 34
Build-Asset 'Generiertes Bild 1 (6).png' 'src\assets\brand\welcome-pets.png' -RemoveBackground $false -Padding 0

# Reward art used by the feed and coin-flight animations.
Build-Asset 'Tendli_Food.png' 'src\assets\rewards\star-food.png' -Padding 42
Build-Asset 'Tendli_Coin.png' 'src\assets\rewards\coin.png' -Padding 42
Build-Asset 'Tenldi_Coins_Stack.png' 'src\assets\rewards\coins-stack.png' -Padding 42

Write-Output 'Tendli asset pipeline complete.'
