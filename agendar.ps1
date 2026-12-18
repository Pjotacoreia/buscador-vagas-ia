# Cria uma tarefa no Agendador do Windows que busca vagas a cada 2 horas (8h às 22h).
# Rodar uma vez:  powershell -ExecutionPolicy Bypass -File agendar.ps1
# Remover:        Unregister-ScheduledTask -TaskName "BuscarVagasIA" -Confirm:$false
$dir  = Split-Path -Parent $MyInvocation.MyCommand.Path
$node = (Get-Command node).Source
$acao = New-ScheduledTaskAction -Execute $node -Argument "`"$dir\buscar-vagas.mjs`"" -WorkingDirectory $dir
$gatilho = New-ScheduledTaskTrigger -Daily -At 8am
$gatilho.Repetition = (New-ScheduledTaskTrigger -Once -At 8am -RepetitionInterval (New-TimeSpan -Hours 2) -RepetitionDuration (New-TimeSpan -Hours 14)).Repetition
$conf = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "BuscarVagasIA" -Action $acao -Trigger $gatilho -Settings $conf -Description "Busca vagas de IA/Claude na Gupy" -Force | Out-Null
Write-Host "Tarefa 'BuscarVagasIA' criada: roda a cada 2h entre 8h e 22h."
