# Buscador de vagas de IA com análise pelo Claude

Busca vagas de IA na Gupy a cada rodada, filtra por três frentes (implantação/consultoria de IA,
automação com IA e desenvolvimento de IA) e usa a **API do Claude** para comparar cada vaga com o currículo:
nota de 0 a 10, recomendação, pontos fortes, lacunas e uma carta de apresentação pronta.

## Como funciona

1. `buscar-vagas.mjs` lê o portal da Gupy (`portal.gupy.io/job-search`) para cada termo do `config.json`.
2. Filtros: o título precisa ser de IA/automação; sênior, coordenação e gerência são descartados; vagas
   pleno/especialista só passam nas frentes de implantação e automação.
3. `analisar-vagas.mjs` manda cada vaga nova para o Claude (`claude-opus-5-5`) junto com o currículo, pedindo
   **saída estruturada em JSON** (schema validado). O currículo fica num prompt de sistema com **cache**,
   então só a vaga é cobrada inteira a cada chamada.
4. Resultado: `vagas.json` (histórico), `VAGAS-NOVAS.md` (ranking) e `cartas/<id>.md` (análise + carta).
5. Notificação no Windows quando aparece vaga com nota alta.

## Ativar a análise com IA

A análise precisa de uma credencial da API do Claude (conta no Console, separada do claude.ai):

1. Acesse https://console.anthropic.com, crie uma conta e adicione créditos (US$ 5 já duram bastante).
2. Em **API Keys**, crie uma chave.
3. Copie `.env.example` para `.env` e cole a chave depois de `ANTHROPIC_API_KEY=`.

O `.env` não sai da sua máquina e está no `.gitignore`. Custo estimado: alguns centavos de dólar por vaga.

## Comandos

```bash
npm install                        # uma vez
node buscar-vagas.mjs              # busca + análise + notificação
node buscar-vagas.mjs --sem-ia     # só busca
node analisar-vagas.mjs gupy-123   # (re)analisa vagas específicas
powershell -ExecutionPolicy Bypass -File agendar.ps1   # agenda a cada 2h (8h-22h)
```

## Dados pessoais (não versionados)

A análise lê o currículo de `curriculo/curriculo.html` e as respostas padrão de `curriculo/perfil.md`.
Essa pasta, as vagas encontradas (`vagas.json`, `VAGAS-NOVAS.md`) e as cartas (`cartas/`) ficam só na
máquina local: crie a sua pasta `curriculo/` com esses dois arquivos para usar o projeto.
