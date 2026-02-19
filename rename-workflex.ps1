# Rename all workpay references to workflex in Android Java files
cd "e:\Source Code\workpay\android\app\src\main\java\com\workpay\app"

$count = 0
Get-ChildItem -Recurse -Filter "*.kt" | ForEach-Object {
    $count++
    Write-Host "[$count/41] Processing: $($_.Name)"
    
    $content = Get-Content $_.FullName
    $content = $content -replace 'package com\.workpay\.app', 'package com.workflex.app'
    $content = $content -replace 'import com\.workpay\.app', 'import com.workflex.app'
    $content = $content -replace 'WorkPayRepository', 'WorkFlexRepository'
    $content = $content -replace 'WorkPayTheme', 'WorkFlexTheme'
    $content = $content -replace 'WorkPayApp', 'WorkFlexApp'
    $content = $content -replace 'WorkPayApplication', 'WorkFlexApplication'
    $content = $content -replace 'com\.workpay\.app', 'com.workflex.app'
    
    $content | Set-Content $_.FullName
}

Write-Host "✅ Updated all 41 Kotlin files"
