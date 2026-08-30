# 一键打包脚本 - 家人杀项目
# 使用方法：右键点击此文件，选择"使用PowerShell运行"

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  家人杀项目 - 一键打包工具" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# 设置源目录和目标目录
$sourcePath = $PSScriptRoot
$targetPath = Join-Path $sourcePath "项目备份_$(Get-Date -Format 'yyyy-MM-dd_HH-mm-ss')"

# 创建目标目录
Write-Host "[1/6] 创建备份目录..." -ForegroundColor Yellow
New-Item -ItemType Directory -Force -Path $targetPath | Out-Null
Write-Host "      备份目录: $targetPath" -ForegroundColor Green

# 复制项目根目录文件
Write-Host "[2/6] 复制项目根目录文件..." -ForegroundColor Yellow
Copy-Item "$sourcePath\package.json" "$targetPath\" -Force
Copy-Item "$sourcePath\.creator" "$targetPath\" -Recurse -Force -ErrorAction SilentlyContinue
Write-Host "      已复制 package.json 和 .creator" -ForegroundColor Green

# 创建assets目录结构
Write-Host "[3/6] 复制 assets 目录..." -ForegroundColor Yellow
$assetsTarget = Join-Path $targetPath "assets"
New-Item -ItemType Directory -Force -Path $assetsTarget | Out-Null

# 复制scripts目录
Copy-Item "$sourcePath\assets\scripts" "$assetsTarget\" -Recurse -Force
Write-Host "      已复制 scripts/" -ForegroundColor Green

# 复制Prefab目录
Copy-Item "$sourcePath\assets\Prefab" "$assetsTarget\" -Recurse -Force
Write-Host "      已复制 Prefab/" -ForegroundColor Green

# 复制characters目录
Copy-Item "$sourcePath\assets\characters" "$assetsTarget\" -Recurse -Force
Write-Host "      已复制 characters/" -ForegroundColor Green

# 复制pics目录
Copy-Item "$sourcePath\assets\pics" "$assetsTarget\" -Recurse -Force
Write-Host "      已复制 pics/" -ForegroundColor Green

# 复制场景文件
$sceneFiles = Get-ChildItem "$sourcePath\assets\*.scene"
foreach ($file in $sceneFiles) {
    Copy-Item $file.FullName "$assetsTarget\" -Force
}
Write-Host "      已复制 $($sceneFiles.Count) 个场景文件" -ForegroundColor Green

# 复制Excel和JSON文件
$excelFiles = Get-ChildItem "$sourcePath\assets\*.xlsx"
foreach ($file in $excelFiles) {
    Copy-Item $file.FullName "$assetsTarget\" -Force
}
Write-Host "      已复制 $($excelFiles.Count) 个Excel文件" -ForegroundColor Green

$jsonFiles = Get-ChildItem "$sourcePath\assets\*.json"
foreach ($file in $jsonFiles) {
    Copy-Item $file.FullName "$assetsTarget\" -Force
}
Write-Host "      已复制 $($jsonFiles.Count) 个JSON文件" -ForegroundColor Green

# 复制根目录图片
$rootPngFiles = @("按钮.png", "背景图.png", "身份牌.png")
foreach ($file in $rootPngFiles) {
    $filePath = Join-Path $sourcePath "assets\$file"
    if (Test-Path $filePath) {
        Copy-Item $filePath "$assetsTarget\" -Force
        Write-Host "      已复制 $file" -ForegroundColor Green
    }
}

# 创建文档目录
Write-Host "[4/6] 复制开发文档..." -ForegroundColor Yellow
$docsTarget = Join-Path $targetPath "开发文档"
New-Item -ItemType Directory -Force -Path $docsTarget | Out-Null

# 复制项目文档
$docFiles = @(
    "项目进度报告.md",
    "后续项目规划.md",
    "开发计划.md",
    "编辑器设置指南.md",
    "UI创建指南.md",
    "玩家选择界面配置指南.md",
    "游戏场景配置指南.md",
    "角色卡牌配置指南.md",
    "卡牌预制体创建指南.md",
    "卡牌详情弹窗配置指南.md",
    "Tooltip配置指南.md",
    "牌堆和弃牌堆配置指南.md",
    "第五阶段-回合制游戏流程开发指南.md",
    "第六阶段-卡牌交互系统开发指南.md",
    "卡牌交互系统操作指南与设计逻辑.md",
    "问题修复说明.md",
    "项目打包转移指南.md"
)

foreach ($file in $docFiles) {
    $filePath = Join-Path $sourcePath $file
    if (Test-Path $filePath) {
        Copy-Item $filePath "$docsTarget\" -Force
    }
}

# 复制资产目录的文档
$assetsDoc = Join-Path $sourcePath "assets\开发规范及详细规则文档.md"
if (Test-Path $assetsDoc) {
    Copy-Item $assetsDoc "$docsTarget\" -Force
}

$docCount = (Get-ChildItem $docsTarget -File).Count
Write-Host "      已复制 $docCount 个文档" -ForegroundColor Green

# 复制打包指南
$guideFile = Join-Path $sourcePath "项目打包转移指南.md"
if (Test-Path $guideFile) {
    Copy-Item $guideFile "$targetPath\" -Force
}

# 计算大小
Write-Host "[5/6] 计算备份大小..." -ForegroundColor Yellow
$size = (Get-ChildItem $targetPath -Recurse | Measure-Object -Property Length -Sum).Sum
$sizeInMB = [math]::Round($size / 1MB, 2)
Write-Host "      备份大小: $sizeInMB MB" -ForegroundColor Green

# 完成
Write-Host "[6/6] 打包完成！" -ForegroundColor Yellow
Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  打包完成！" -ForegroundColor Cyan
Write-Host "  备份位置: $targetPath" -ForegroundColor Cyan
Write-Host "  备份大小: $sizeInMB MB" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "下一步操作：" -ForegroundColor Yellow
Write-Host "1. 打开备份文件夹" -ForegroundColor White
Write-Host "2. 压缩整个文件夹为 ZIP 格式" -ForegroundColor White
Write-Host "3. 上传到云端存储" -ForegroundColor White
Write-Host "4. 在新电脑上下载并解压" -ForegroundColor White
Write-Host "5. 按照 项目打包转移指南.md 中的说明恢复项目" -ForegroundColor White
Write-Host ""

# 打开备份文件夹
$response = Read-Host "是否打开备份文件夹？(Y/N)"
if ($response -eq "Y" -or $response -eq "y") {
    Start-Process explorer.exe $targetPath
}
