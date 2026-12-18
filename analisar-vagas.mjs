// Analisa vagas com a API do Claude: compara cada vaga com o currículo,
// dá nota 0-10, aponta pontos fortes/lacunas e escreve uma carta de apresentação.
// Uso direto: node analisar-vagas.mjs [gupy-123 gupy-456 ...]   (sem IDs = todas as pendentes sem análise)
// Também é chamado automaticamente por buscar-vagas.mjs.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";

const DIR = path.dirname(fileURLToPath(import.meta.url));
if (fs.existsSync(path.join(DIR, ".env"))) process.loadEnvFile(path.join(DIR, ".env"));

const SCHEMA = {
  type: "object",
  properties: {
    nota: { type: "integer", description: "0 a 10: quanto o candidato combina com a vaga e tem chance real" },
    frente: { type: "string", enum: ["implantacao", "automacao", "dev", "outra"] },
    nivel_exigido: { type: "string", description: "Nível que a vaga realmente pede, ex.: 'estágio', 'júnior', 'pleno (3+ anos)'" },
    recomendacao: { type: "string", enum: ["candidatar", "talvez", "pular"] },
    resumo: { type: "string", description: "Uma frase explicando a nota" },
    pontos_fortes: { type: "array", items: { type: "string" }, description: "Até 4 pontos do currículo que batem com a vaga" },
    lacunas: { type: "array", items: { type: "string" }, description: "Até 4 requisitos da vaga que o candidato não demonstra" },
    carta: { type: "string", description: "Carta de apresentação curta para colar no formulário" },
  },
  required: ["nota", "frente", "nivel_exigido", "recomendacao", "resumo", "pontos_fortes", "lacunas", "carta"],
  additionalProperties: false,
};

function textoDoCurriculo() {
  const html = fs.readFileSync(path.join(DIR, "curriculo", "curriculo.html"), "utf8");
  const curriculo = html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(li|p|div|h[12])[^>]*>/g, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ")
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
  const perfil = fs.readFileSync(path.join(DIR, "curriculo", "perfil.md"), "utf8")
    .split("\n").filter((l) => !/FALTA|E-mail|Telefone/.test(l)).join("\n");
  return { curriculo, perfil };
}

function promptDoSistema() {
  const { curriculo, perfil } = textoDoCurriculo();
  return `Você é um recrutador técnico brasileiro experiente em vagas de IA. Avalie vagas para o candidato abaixo com honestidade: o objetivo é ele gastar tempo só com vagas em que tem chance real.

Como avaliar:
- Frentes de interesse: "implantacao" (implantação/consultoria de IA em empresas, conectores, MCP, Copilot), "automacao" (automação com IA, agentes, n8n, RPA, chatbots) e "dev" (desenvolvimento/engenharia de IA). Use "outra" se não for nenhuma.
- Ele busca estágio ou júnior em dev; em implantação e automação, pleno também vale se a vaga valorizar infraestrutura e a experiência prática dele.
- Nota 8-10: combina muito e ele atende quase todos os requisitos obrigatórios. 5-7: combina em parte, vale tentar. 0-4: nível, área ou requisitos obrigatórios muito distantes.
- "candidatar" para nota >= 7, "talvez" para 5-6, "pular" abaixo de 5.
- Considere a cidade: ele mora em Uberlândia - MG; vaga presencial ou híbrida em outra cidade pesa contra, a não ser que a vaga ofereça mudança.

Como escrever a carta:
- Português do Brasil, primeira pessoa, até 900 caracteres, tom direto e sem clichês ("sou apaixonado por", "venho por meio desta").
- Ligue 2 ou 3 experiências ou projetos reais do currículo aos requisitos da vaga, citando o nome da empresa.
- Nunca invente fatos, números, ferramentas ou experiências que não estejam no currículo. Se faltar algo que a vaga pede, não finja ter: mostre o que ele tem de mais próximo.
- Não inclua saudação com nome de recrutador nem assinatura com contatos.

<curriculo>
${curriculo}
</curriculo>

<perfil>
${perfil}
</perfil>`;
}

function textoDaVaga(v) {
  return `<vaga>
Título: ${v.titulo}
Empresa: ${v.empresa}
Modelo: ${v.modelo}${v.cidade ? ` (${v.cidade})` : ""}
Publicada em: ${new Date(v.publicada).toLocaleDateString("pt-BR")}
Descrição:
${v.descricao || "(sem descrição)"}
</vaga>

Avalie esta vaga para o candidato.`;
}

/** Analisa as vagas indicadas (objetos de vagas.json). Retorna quantas foram analisadas. */
export async function analisarVagas(vagas, { modelo = "claude-opus-5-5", esforco = "medium", aoAnalisar } = {}) {
  if (!vagas.length) return 0;
  const client = new Anthropic();
  const system = [{ type: "text", text: promptDoSistema(), cache_control: { type: "ephemeral" } }];
  let feitas = 0;

  for (const v of vagas) {
    try {
      const resp = await client.beta.messages.create({
        model: modelo,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default", // se o modelo recusar por política, a API tenta o modelo reserva recomendado
        output_config: { effort: esforco, format: { type: "json_schema", schema: SCHEMA } },
        system,
        messages: [{ role: "user", content: textoDaVaga(v) }],
      });

      if (resp.stop_reason === "refusal") {
        console.error(`  [IA] ${v.id}: o modelo recusou (${resp.stop_details?.category ?? "sem categoria"})`);
        continue;
      }
      if (resp.stop_reason === "max_tokens") {
        console.error(`  [IA] ${v.id}: resposta cortada (max_tokens)`);
        continue;
      }
      const texto = resp.content.filter((b) => b.type === "text").map((b) => b.text).join("");
      let analise;
      try { analise = JSON.parse(texto); }
      catch { console.error(`  [IA] ${v.id}: resposta fora do formato`); continue; }
      if (typeof analise.nota !== "number" || typeof analise.carta !== "string") {
        console.error(`  [IA] ${v.id}: resposta sem os campos esperados`); continue;
      }
      analise.nota = Math.max(0, Math.min(10, Math.round(analise.nota)));
      analise.modelo = resp.model;
      analise.analisadaEm = new Date().toISOString();
      v.analise = analise;
      feitas++;
      console.log(`  [IA] ${v.id}: ${analise.nota}/10 (${analise.recomendacao}) — ${analise.resumo}`);
      aoAnalisar?.(v);
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) {
        console.error("  [IA] Credencial inválida. Confira a ANTHROPIC_API_KEY no arquivo .env.");
        break;
      } else if (e instanceof Anthropic.RateLimitError) {
        console.error("  [IA] Limite de uso atingido; o resto fica para a próxima rodada.");
        break;
      } else if (e instanceof Anthropic.APIError) {
        console.error(`  [IA] ${v.id}: erro da API ${e.status}: ${e.message}`);
      } else if (/api.?key|apiKey|credential|authentication/i.test(String(e?.message))) {
        console.error("  [IA] Sem credencial da API do Claude. Veja o README.md para ativar a análise.");
        break;
      } else {
        throw e;
      }
    }
  }
  return feitas;
}

export function salvarCarta(v) {
  if (!v.analise?.carta) return;
  const dir = path.join(DIR, "cartas");
  fs.mkdirSync(dir, { recursive: true });
  const a = v.analise;
  fs.writeFileSync(path.join(dir, `${v.id}.md`),
    `# ${v.titulo} — ${v.empresa}\n\n${v.url}\n\n**Nota:** ${a.nota}/10 · **Recomendação:** ${a.recomendacao} · **Frente:** ${a.frente} · **Nível pedido:** ${a.nivel_exigido}\n\n${a.resumo}\n\n` +
    `**Pontos fortes:**\n${a.pontos_fortes.map((x) => `- ${x}`).join("\n")}\n\n**Lacunas:**\n${a.lacunas.map((x) => `- ${x}`).join("\n")}\n\n## Carta de apresentação\n\n${a.carta}\n`);
}

// Execução direta
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cfg = JSON.parse(fs.readFileSync(path.join(DIR, "config.json"), "utf8")).analiseIA || {};
  const dbPath = path.join(DIR, "vagas.json");
  const db = JSON.parse(fs.readFileSync(dbPath, "utf8"));
  const ids = process.argv.slice(2);
  const alvo = ids.length ? ids.map((id) => db[id]).filter(Boolean)
    : Object.values(db).filter((v) => v.status === "nova" && !v.analise);
  console.log(`Analisando ${alvo.length} vaga(s) com ${cfg.modelo || "claude-opus-5-5"}...`);
  const n = await analisarVagas(alvo, {
    modelo: cfg.modelo, esforco: cfg.esforco,
    aoAnalisar: (v) => { salvarCarta(v); fs.writeFileSync(dbPath, JSON.stringify(db, null, 2)); },
  });
  console.log(`${n} analisada(s). Rode "node buscar-vagas.mjs --silencioso" para atualizar o relatório.`);
}
