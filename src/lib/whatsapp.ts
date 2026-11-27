/**
 * Regras do envio pelo WhatsApp (API oficial da Meta, "Cloud API"), sem acesso a banco nem a rede.
 * A oficina só pode mandar a primeira mensagem com um modelo aprovado pela Meta; cada uma é cobrada.
 */

/** Versão da Graph API usada nas chamadas. */
export const VERSAO_GRAPH = "v25.0";

/** Preço por mensagem de utilidade no Brasil (tabela da Meta em BRL, vigente desde 1º/10/2026). */
export const PRECO_UTILIDADE_BRL = 0.035;

/** Máximo de mensagens por clique em "Enviar": cabe no tempo de uma requisição. */
export const MAX_POR_ENVIO = 100;

/** Texto sugerido para cadastrar o modelo na Meta (categoria Utilidade, idioma Português (BR)). */
export const MODELO_SUGERIDO =
  "Olá, {{1}}! A troca de óleo do seu {{2}}, placa {{3}}, está prevista para {{4}}. Responda esta mensagem para combinar o melhor horário.";

export type Periodo = "proximos7" | "ultimos30" | "ultimos180" | "todas";

export const PERIODOS: { valor: Periodo; rotulo: string }[] = [
  { valor: "proximos7", rotulo: "Vencem nos próximos 7 dias" },
  { valor: "ultimos30", rotulo: "Venceram nos últimos 30 dias" },
  { valor: "ultimos180", rotulo: "Venceram nos últimos 6 meses" },
  { valor: "todas", rotulo: "Todas vencidas (e as dos próximos 7 dias)" },
];

const DIA = 24 * 60 * 60 * 1000;

/** Faixa de datas da próxima troca para cada período (datas UTC à meia-noite). */
export function faixaDoPeriodo(periodo: Periodo, hoje: Date): { de: Date | null; ate: Date } {
  const mais = (dias: number) => new Date(hoje.getTime() + dias * DIA);
  switch (periodo) {
    case "proximos7":
      return { de: hoje, ate: mais(7) };
    case "ultimos30":
      return { de: mais(-30), ate: hoje };
    case "ultimos180":
      return { de: mais(-180), ate: hoje };
    case "todas":
      return { de: null, ate: mais(7) };
  }
}

export function lerPeriodo(valor: unknown): Periodo {
  return PERIODOS.some((p) => p.valor === valor) ? (valor as Periodo) : "proximos7";
}

/**
 * Número no formato que a Meta pede (55 + DDD + número, só dígitos).
 * Devolve null para telefone fixo, incompleto ou estrangeiro: esses não recebem.
 */
export function telefoneWhatsapp(valor: string | null | undefined): string | null {
  let d = (valor ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return null;
  const ddd = Number(d.slice(0, 2));
  if (ddd < 11 || d[1] === "0") return null; // DDD vai de 11 a 99 e nunca termina em 0
  if (d.length === 11 && d[2] !== "9") return null;
  if (d.length === 10 && !/[6-9]/.test(d[2]!)) return null; // 2 a 5: telefone fixo
  return `55${d}`;
}

function capitalizar(palavra: string): string {
  return palavra.charAt(0).toLocaleUpperCase("pt-BR") + palavra.slice(1).toLocaleLowerCase("pt-BR");
}

/** A Meta recusa parâmetro com quebra de linha, tabulação ou mais de 4 espaços seguidos. */
function limparParametro(texto: string): string {
  return texto.replace(/\s+/g, " ").trim().slice(0, 200);
}

export interface DadosLembrete {
  nomeCliente: string;
  modelo: string;
  placa: string;
  proximaTrocaData: Date;
}

/** Os 4 valores do modelo: {{1}} primeiro nome, {{2}} carro, {{3}} placa, {{4}} data. */
export function parametrosLembrete(d: DadosLembrete): string[] {
  const primeiro = d.nomeCliente.trim().split(/\s+/)[0] ?? "";
  const data = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" }).format(d.proximaTrocaData);
  return [capitalizar(primeiro) || "cliente", d.modelo, d.placa, data].map(limparParametro);
}

/** Corpo do POST /{phone-number-id}/messages para um modelo com parâmetros no texto. */
export function corpoModelo(para: string, modelo: string, idioma: string, parametros: string[]) {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: para,
    type: "template",
    template: {
      name: modelo,
      language: { code: idioma },
      components: parametros.length ? [{ type: "body", parameters: parametros.map((text) => ({ type: "text", text })) }] : [],
    },
  };
}

/** Texto do lembrete como o cliente vai ler (para a prévia na tela). */
export function previaLembrete(parametros: string[]): string {
  return MODELO_SUGERIDO.replace(/\{\{(\d)\}\}/g, (_, n: string) => parametros[Number(n) - 1] ?? "");
}

/** Situação da troca em relação a hoje, para a lista. */
export function situacaoTroca(proxima: Date, hoje: Date): string {
  const dias = Math.round((proxima.getTime() - hoje.getTime()) / DIA);
  if (dias === 0) return "Vence hoje";
  if (dias > 0) return dias === 1 ? "Vence amanhã" : `Vence em ${dias} dias`;
  const atraso = -dias;
  if (atraso < 60) return atraso === 1 ? "Venceu ontem" : `Venceu há ${atraso} dias`;
  const meses = Math.floor(atraso / 30);
  return meses < 24 ? `Venceu há ${meses} meses` : `Venceu há ${Math.floor(meses / 12)} anos`;
}

export function custoEstimado(quantidade: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(quantidade * PRECO_UTILIDADE_BRL);
}

/** Resposta de erro da Graph API ({ error: { code, message, error_data } }) em português para a oficina. */
export function erroDaMeta(resposta: unknown): string {
  const erro = (resposta as { error?: { code?: number; error_subcode?: number; message?: string } } | null)?.error;
  const codigo = erro?.code;
  switch (codigo) {
    case 190:
      return "Token inválido ou vencido. Gere um token permanente na Meta e salve de novo na configuração.";
    case 10:
    case 200:
      return "O token não tem permissão para mandar mensagens por este número (whatsapp_business_messaging).";
    case 100:
      return "A Meta recusou os dados do envio. Confira a identificação do número de telefone.";
    case 131026:
      return "Este número não recebe mensagens no WhatsApp.";
    case 131030:
      return "Número fora da lista de teste. Na conta de teste da Meta, cadastre o número em \"Para\" antes de enviar.";
    case 131042:
      return "A Meta não aceitou a cobrança. Confira a forma de pagamento da conta do WhatsApp Business.";
    case 131049:
      return "A Meta não entregou para não cansar o cliente com mensagens. Tente de novo outro dia.";
    case 131056:
    case 130429:
    case 80007:
      return "Muitas mensagens em pouco tempo. Espere alguns minutos e envie o restante.";
    case 132000:
      return "O modelo aprovado na Meta não tem os 4 campos ({{1}} a {{4}}) que o sistema manda.";
    case 132001:
      return "A Meta não achou o modelo com este nome e idioma. Confira o nome do modelo e se ele já foi aprovado.";
    case 132015:
    case 132016:
      return "O modelo está pausado ou desativado na Meta.";
    case 133010:
      return "O número da oficina ainda não foi registrado na API do WhatsApp.";
    case 368:
    case 131031:
      return "A conta do WhatsApp Business está bloqueada ou restrita pela Meta.";
    default:
      return codigo ? `A Meta recusou o envio (código ${codigo}).` : "A Meta não respondeu como esperado. Tente de novo em instantes.";
  }
}
