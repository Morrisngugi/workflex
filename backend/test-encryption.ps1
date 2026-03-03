# Test Payslip PDF Encryption
# Usage: .\test-encryption.ps1 -PayslipId 233

param(
    [Parameter(Mandatory=$true)]
    [int]$PayslipId
)

$backend = "https://workflexbackend-development.up.railway.app"

Write-Host "`n🔍 Testing Payslip Encryption for ID: $PayslipId" -ForegroundColor Cyan
Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`n" -ForegroundColor Gray

# Get JWT token (you need to be logged in)
Write-Host "📝 Please paste your JWT token (from browser localStorage or login response):" -ForegroundColor Yellow
$token = Read-Host

Write-Host "`n🔄 Fetching encryption status..." -ForegroundColor Yellow

try {
    $headers = @{
        "Authorization" = "Bearer $token"
        "Content-Type" = "application/json"
    }
    
    $url = "$backend/payroll/test-encryption/$PayslipId"
    $response = Invoke-RestMethod -Uri $url -Method Get -Headers $headers
    
    Write-Host "`n✅ Encryption Test Results:" -ForegroundColor Green
    Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
    Write-Host "Payslip ID:        " -NoNewline; Write-Host $response.payslipId -ForegroundColor White
    Write-Host "PDF Path:          " -NoNewline; Write-Host $response.pdfPath -ForegroundColor White
    Write-Host "Stored Password:   " -NoNewline; Write-Host $response.pdfPassword -ForegroundColor Cyan
    Write-Host "File Size:         " -NoNewline; Write-Host "$($response.fileSize) bytes" -ForegroundColor White
    Write-Host "File Exists:       " -NoNewline; Write-Host $response.fileExists -ForegroundColor White
    Write-Host "Encryption Status: " -NoNewline; 
    
    if ($response.encryptionStatus -eq "encrypted") {
        Write-Host "🔒 ENCRYPTED" -ForegroundColor Green
    } else {
        Write-Host "⚠️  $($response.encryptionStatus)" -ForegroundColor Red
    }
    
    Write-Host "`nQPDF Check Output:" -ForegroundColor Yellow
    Write-Host $response.qpdfCheckOutput -ForegroundColor Gray
    
    if ($response.qpdfCheckError) {
        Write-Host "`nQPDF Check Error:" -ForegroundColor Yellow
        Write-Host $response.qpdfCheckError -ForegroundColor Gray
    }
    
    Write-Host "`nPDF Encryption Info:" -ForegroundColor Yellow
    Write-Host $response.pdfEncryptionInfo -ForegroundColor Gray
    
    Write-Host "`n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Gray
    Write-Host "`n💡 Try opening the PDF with password: " -NoNewline; Write-Host $response.pdfPassword -ForegroundColor Cyan
    
} catch {
    Write-Host "`n❌ Error: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "`nFull error details:" -ForegroundColor Yellow
    Write-Host $_.Exception | Format-List -Force
}

Write-Host ""
