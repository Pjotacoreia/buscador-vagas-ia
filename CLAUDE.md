# Projeto: candidatura a vagas de IA/Claude (semiautomático)

Perfil buscado (3 frentes): implantação/consultoria de IA (júnior e pleno), automação com IA (júnior e pleno) e dev de IA (estágio/júnior). Só vagas remotas (Brasil) ou híbridas/presenciais em Uberlândia - MG, onde mora.

## Peças
- `buscar-vagas.mjs` — busca na Gupy (dados `__NEXT_DATA__` de portal.gupy.io/job-search/term=...), filtra por `config.json`, salva em `vagas.json` e gera `VAGAS-NOVAS.md`.
- `analisar-vagas.mjs` — API do Claude (claude-opus-5-5, saída JSON estruturada, fallbacks "default"): nota 0-10, recomendação, pontos fortes/lacunas e carta em `cartas/<id>.md`. Credencial em `.env` (ANTHROPIC_API_KEY).
- `agendar.ps1` — cria a tarefa "BuscarVagasIA" no Agendador do Windows (a cada 2h).
- `curriculo/` — currículo em PDF + `perfil.md` (dados e respostas padrão para formulários).

## Fluxo de candidatura (quando o usuário pedir "candidata nas vagas X")
1. Rodar `node buscar-vagas.mjs --silencioso` se `vagas.json` estiver desatualizado.
2. Para cada ID pedido, abrir `url` de `vagas.json` em uma aba nova do Chrome (Claude in Chrome), com o usuário logado na Gupy.
3. Preencher com dados de `curriculo/perfil.md`; enviar `curriculo/Curriculo-Joao-Pedro-Silva-Ribeiro.pdf`. Se existir `cartas/<id>.md`, usar a carta de lá (revisar antes) em campos de apresentação.
4. Perguntas abertas: responder com base no perfil, de forma específica à vaga. Se faltar informação (pretensão salarial nova, documento, teste técnico), PARAR e perguntar ao usuário.
5. Nunca contornar CAPTCHA. Nunca enviar sem o usuário ter aprovado aquela vaga.
6. Após enviar: setar `status: "candidatado"` e `candidatadoEm` em `vagas.json`; se descartada: `status: "descartada"`. Rodar o script de novo para atualizar `VAGAS-NOVAS.md`.

## Análise gratuita (quando o usuário pedir "analisa as vagas novas")
A análise pela API está desligada (`analiseIA.ativa: false`) para não ter custo. Quem analisa é o Claude Code, na conversa:
1. Rodar `node buscar-vagas.mjs --silencioso` para atualizar.
2. Para cada vaga de `vagas.json` com `status: "nova"` e sem `analise`, comparar a `descricao` com `curriculo/curriculo.html` e `curriculo/perfil.md`.
3. Gravar em `v.analise` o mesmo formato do schema de `analisar-vagas.mjs`: `{nota, frente, nivel_exigido, recomendacao: "candidatar"|"talvez"|"pular", resumo, pontos_fortes[], lacunas[], carta}`. Nunca inventar experiência (ver as regras do prompt de sistema em `analisar-vagas.mjs`).
4. Para nota >= 6, escrever `cartas/<id>.md` (análise + carta de até 900 caracteres).
5. Rodar `node buscar-vagas.mjs --silencioso --sem-ia` para refazer o `VAGAS-NOVAS.md` e mostrar ao usuário o ranking.
