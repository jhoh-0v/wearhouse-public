param()

$env:SPRING_PROFILES_ACTIVE = "local"
$env:RECOMMENDATION_AI_PROVIDER = "local"
$env:VIRTUAL_TRY_ON_GENERATION_PROVIDER = "local"

Set-Location "C:\WearHouse-Project\backend"
.\gradlew.bat bootRun
