# Projeto: candidatura a vagas de IA/Claude (semiautomático)

Perfil buscado (3 frentes): implantação/consultoria de IA (júnior e pleno), automação com IA (júnior e pleno) e dev de IA (estágio/júnior). Remoto (Brasil) ou híbrido/presencial. Mora em Uberlândia - MG.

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
