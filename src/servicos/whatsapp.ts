import { db } from "@/lib/db";
import { cifrar, decifrar } from "@/lib/cifra";
import { hojeUTC } from "@/lib/datas";
import { ErroDeNegocio } from "@/lib/erros";
import { exigirAdmin, type Ator } from "@/lib/permissoes";
import { formatarPlaca } from "@/lib/placa";
import {
  corpoModelo,
  erroDaMeta,
  faixaDoPeriodo,
  MAX_POR_ENVIO,
  parametrosLembrete,
  situacaoTroca,
  telefoneWhatsapp,
  VERSAO_GRAPH,
  type Periodo,
} from "@/lib/whatsapp";
import { ehDemonstracao } from "./demonstracao-guarda";

const TIPO_LEMBRETE = "LEMBRETE_TROCA";
const AVISO_DEMO_WHATSAPP = "Na demonstração o WhatsApp fica desligado: os clientes são fictícios e nenhuma mensagem é enviada.";

/** Erros que valem para qualquer cliente (token, modelo, pagamento, limite): não adianta tentar os próximos. */
const ERROS_GERAIS = new Set([10, 100, 190, 200, 368, 80007, 130429, 131031, 131042, 131056, 132000, 132001, 132015, 132016, 133010]);

async function exigirForaDaDemo(empresaId: string): Promise<void> {
  if (await ehDemonstracao(empresaId)) throw new ErroDeNegocio(AVISO_DEMO_WHATSAPP);
}

// ---------------------------------------------------------------------
// Configuração
// ---------------------------------------------------------------------

/** O que a tela mostra da configuração. O token nunca sai do servidor, só os 4 últimos caracteres. */
export async function obterConfig(ator: Ator) {
  const empresaId = exigirAdmin(ator);
  return db.configWhatsapp.findUnique({
    where: { empresaId },
    select: { phoneNumberId: true, tokenFinal: true, modeloLembrete: true, idioma: true, atualizadoEm: true },
  });
}

export interface DadosConfig {
  phoneNumberId: string;
  token: string;
  modeloLembrete: string;
  idioma: string;
}

async function graph(caminho: string, token: string, init?: RequestInit): Promise<{ ok: boolean; json: unknown }> {
  const resposta = await fetch(`https://graph.facebook.com/${VERSAO_GRAPH}/${caminho}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const json: unknown = await resposta.json().catch(() => null);
  return { ok: resposta.ok, json };
}

/** Salva a conta depois de conferir na Meta que o número e o token funcionam. Token vazio mantém o salvo. */
export async function salvarConfig(ator: Ator, dados: DadosConfig): Promise<string> {
  const empresaId = exigirAdmin(ator);
  await exigirForaDaDemo(empresaId);

  const phoneNumberId = dados.phoneNumberId.replace(/\D/g, "");
  if (phoneNumberId.length < 10 || phoneNumberId.length > 20) {
    throw new ErroDeNegocio("Informe a identificação do número de telefone (só números, como aparece no painel da Meta).", "phoneNumberId");
  }
  const modelo = dados.modeloLembrete.trim();
  if (!/^[a-z0-9_]{1,512}$/.test(modelo)) {
    throw new ErroDeNegocio("O nome do modelo tem só letras minúsculas, números e _ (ex.: lembrete_troca_oleo).", "modeloLembrete");
  }
  const idioma = dados.idioma.trim() || "pt_BR";
  if (!/^[a-z]{2}(_[A-Z]{2})?$/.test(idioma)) throw new ErroDeNegocio("Idioma no formato da Meta, ex.: pt_BR.", "idioma");

  const atual = await db.configWhatsapp.findUnique({ where: { empresaId }, select: { tokenCifrado: true } });
  const tokenNovo = dados.token.trim();
  if (!tokenNovo && !atual) throw new ErroDeNegocio("Cole o token de acesso da Meta.", "token");
  if (tokenNovo && (tokenNovo.length < 20 || /\s/.test(tokenNovo))) throw new ErroDeNegocio("O token parece incompleto. Copie de novo no painel da Meta.", "token");
  const token = tokenNovo || decifrar(atual!.tokenCifrado);

  let conferido: { ok: boolean; json: unknown };
  try {
    conferido = await graph(`${phoneNumberId}?fields=display_phone_number,verified_name`, token);
  } catch {
    throw new ErroDeNegocio("Não foi possível falar com a Meta agora. Tente de novo em instantes.");
  }
  if (!conferido.ok) throw new ErroDeNegocio(erroDaMeta(conferido.json));
  const info = conferido.json as { display_phone_number?: string; verified_name?: string };

  const gravar = {
    phoneNumberId,
    modeloLembrete: modelo,
    idioma,
    ...(tokenNovo ? { tokenCifrado: cifrar(tokenNovo), tokenFinal: tokenNovo.slice(-4) } : {}),
  };
  await db.configWhatsapp.upsert({
    where: { empresaId },
    create: { empresaId, tokenCifrado: cifrar(token), tokenFinal: token.slice(-4), ...gravar },
    update: gravar,
  });
  return [info.verified_name, info.display_phone_number].filter(Boolean).join(" · ") || "número conferido";
}

export async function removerConfig(ator: Ator): Promise<void> {
  const empresaId = exigirAdmin(ator);
  await db.configWhatsapp.deleteMany({ where: { empresaId } });
}

// ---------------------------------------------------------------------
// Envio
// ---------------------------------------------------------------------

type Resultado = { ok: true; id: string | null } | { ok: false; mensagem: string; geral: boolean };

async function contaDaOficina(empresaId: string) {
  const config = await db.configWhatsapp.findUnique({ where: { empresaId } });
  if (!config) throw new ErroDeNegocio("Configure a conta do WhatsApp antes de enviar.");
  let token: string;
  try {
    token = decifrar(config.tokenCifrado);
  } catch {
    throw new ErroDeNegocio("O token salvo não abre mais (o segredo do servidor mudou). Salve o token de novo na configuração.");
  }
  return { ...config, token };
}

async function mandarModelo(conta: Awaited<ReturnType<typeof contaDaOficina>>, para: string, parametros: string[]): Promise<Resultado> {
  try {
    const { ok, json } = await graph(`${conta.phoneNumberId}/messages`, conta.token, {
      method: "POST",
      body: JSON.stringify(corpoModelo(para, conta.modeloLembrete, conta.idioma, parametros)),
    });
    if (ok) return { ok: true, id: (json as { messages?: { id?: string }[] })?.messages?.[0]?.id ?? null };
    const codigo = (json as { error?: { code?: number } } | null)?.error?.code ?? 0;
    return { ok: false, mensagem: erroDaMeta(json), geral: ERROS_GERAIS.has(codigo) };
  } catch {
    // Sem detalhes no log: o erro pode trazer o número do cliente.
    console.error("WhatsApp: falha de rede ao falar com a Meta");
    return { ok: false, mensagem: "Não foi possível falar com a Meta agora. Tente de novo em instantes.", geral: true };
  }
}

/** Mensagem de teste para o número do próprio atendente, com dados de exemplo. Não fica registrada. */
export async function enviarTeste(ator: Ator, telefone: string): Promise<void> {
  const empresaId = exigirAdmin(ator);
  await exigirForaDaDemo(empresaId);
  const para = telefoneWhatsapp(telefone);
  if (!para) throw new ErroDeNegocio("Informe um celular com DDD.", "telefone");
  const conta = await contaDaOficina(empresaId);
  const exemplo = parametrosLembrete({ nomeCliente: "Teste", modelo: "Gol 1.0", placa: "ABC1D23", proximaTrocaData: hojeUTC() });
  const r = await mandarModelo(conta, para, exemplo);
  if (!r.ok) throw new ErroDeNegocio(r.mensagem);
}

export interface ResultadoEnvio {
  enviados: number;
  erros: number;
  pulados: number;
  /** Envio interrompido por um erro que vale para todos (token, modelo, pagamento, limite). */
  interrompido: boolean;
  mensagens: string[];
}

/** Manda o lembrete da troca para as trocas escolhidas (no máximo MAX_POR_ENVIO por vez). */
export async function enviarLembretes(ator: Ator, trocaIds: string[]): Promise<ResultadoEnvio> {
  const empresaId = exigirAdmin(ator);
  await exigirForaDaDemo(empresaId);
  const ids = [...new Set(trocaIds)].slice(0, MAX_POR_ENVIO);
  if (ids.length === 0) throw new ErroDeNegocio("Escolha pelo menos um cliente.");
  const conta = await contaDaOficina(empresaId);

  const trocas = await db.trocaOleo.findMany({
    where: { id: { in: ids }, ordemServico: { empresaId } }, // só trocas da própria oficina
    select: {
      id: true,
      proximaTrocaData: true,
      enviosWhatsapp: { where: { tipo: TIPO_LEMBRETE }, select: { status: true } },
      ordemServico: {
        select: {
          veiculo: { select: { id: true, placa: true, modelo: true, cliente: { select: { id: true, nome: true, telefone: true, whatsappRecusado: true } } } },
        },
      },
    },
  });

  const resultado: ResultadoEnvio = { enviados: 0, erros: 0, pulados: ids.length - trocas.length, interrompido: false, mensagens: [] };
  const anotarMensagem = (m: string) => {
    if (!resultado.mensagens.includes(m) && resultado.mensagens.length < 3) resultado.mensagens.push(m);
  };

  const fila = trocas.filter((t) => {
    const cliente = t.ordemServico.veiculo.cliente;
    const pular = !t.proximaTrocaData || cliente.whatsappRecusado || !telefoneWhatsapp(cliente.telefone) || t.enviosWhatsapp.some((e) => e.status === "ENVIADO");
    if (pular) resultado.pulados++;
    return !pular;
  });

  // 5 de cada vez: rápido sem estourar o limite de mensagens por segundo da Meta.
  let proximo = 0;
  async function trabalhador() {
    while (proximo < fila.length && !resultado.interrompido) {
      const t = fila[proximo++]!;
      const { veiculo } = t.ordemServico;
      const para = telefoneWhatsapp(veiculo.cliente.telefone)!;
      const r = await mandarModelo(
        conta,
        para,
        parametrosLembrete({ nomeCliente: veiculo.cliente.nome, modelo: veiculo.modelo, placa: formatarPlaca(veiculo.placa), proximaTrocaData: t.proximaTrocaData! }),
      );
      const registro = r.ok ? { status: "ENVIADO", mensagemId: r.id, erro: null } : { status: "ERRO", mensagemId: null, erro: r.mensagem };
      await db.envioWhatsapp.upsert({
        where: { trocaOleoId_tipo: { trocaOleoId: t.id, tipo: TIPO_LEMBRETE } },
        create: { empresaId, clienteId: veiculo.cliente.id, veiculoId: veiculo.id, trocaOleoId: t.id, tipo: TIPO_LEMBRETE, ...registro },
        update: { ...registro, criadoEm: new Date() },
      });
      if (r.ok) resultado.enviados++;
      else {
        resultado.erros++;
        anotarMensagem(r.mensagem);
        if (r.geral) resultado.interrompido = true;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(5, fila.length) }, trabalhador));
  resultado.pulados += fila.length - resultado.enviados - resultado.erros;
  return resultado;
}

/** Cliente pediu para não receber (ou voltou a aceitar). Só clientes da própria oficina. */
export async function marcarRecusa(ator: Ator, clienteId: string, recusado: boolean): Promise<void> {
  const empresaId = exigirAdmin(ator);
  await db.cliente.updateMany({ where: { id: clienteId, empresaId }, data: { whatsappRecusado: recusado } });
}

// ---------------------------------------------------------------------
// Lista de lembretes
// ---------------------------------------------------------------------

export interface ItemLembrete {
  trocaId: string;
  clienteId: string;
  cliente: string;
  telefone: string | null;
  podeReceber: boolean;
  motivo: string | null;
  carro: string;
  placa: string;
  proximaTrocaData: Date;
  situacao: string;
  envio: { status: string; em: Date; erro: string | null } | null;
}

/**
 * Carros cuja ÚLTIMA troca de óleo tem a próxima data no período escolhido.
 * Uma troca antiga, de um carro que já trocou de novo, não entra.
 */
export async function listarLembretes(ator: Ator, periodo: Periodo): Promise<ItemLembrete[]> {
  const empresaId = exigirAdmin(ator);
  const hoje = hojeUTC();
  const { de, ate } = faixaDoPeriodo(periodo, hoje);

  const trocas = await db.trocaOleo.findMany({
    where: {
      ordemServico: { empresaId, status: { not: "CANCELADO" } },
      proximaTrocaData: { ...(de ? { gte: de } : {}), lte: ate },
    },
    orderBy: { proximaTrocaData: "desc" },
    take: 3000,
    select: {
      id: true,
      proximaTrocaData: true,
      enviosWhatsapp: { where: { tipo: TIPO_LEMBRETE }, select: { status: true, criadoEm: true, erro: true } },
      ordemServico: {
        select: {
          veiculo: {
            select: { id: true, placa: true, marca: true, modelo: true, cliente: { select: { id: true, nome: true, telefone: true, whatsappRecusado: true } } },
          },
        },
      },
    },
  });
  if (trocas.length === 0) return [];

  const veiculoIds = [...new Set(trocas.map((t) => t.ordemServico.veiculo.id))];
  const ultimas = await db.ordemServico.findMany({
    where: { empresaId, veiculoId: { in: veiculoIds }, status: { not: "CANCELADO" }, trocaOleo: { isNot: null } },
    orderBy: [{ veiculoId: "asc" }, { dataEntrada: "desc" }, { criadoEm: "desc" }],
    distinct: ["veiculoId"],
    select: { trocaOleo: { select: { id: true } } },
  });
  const idsUltimas = new Set(ultimas.map((o) => o.trocaOleo?.id));

  return trocas
    .filter((t) => idsUltimas.has(t.id))
    .map((t) => {
      const { veiculo } = t.ordemServico;
      const { cliente } = veiculo;
      const motivo = cliente.whatsappRecusado ? "Pediu para não receber" : !telefoneWhatsapp(cliente.telefone) ? "Sem celular válido" : null;
      const envio = t.enviosWhatsapp[0];
      return {
        trocaId: t.id,
        clienteId: cliente.id,
        cliente: cliente.nome,
        telefone: cliente.telefone,
        podeReceber: !motivo,
        motivo,
        carro: [veiculo.marca, veiculo.modelo].filter(Boolean).join(" "),
        placa: formatarPlaca(veiculo.placa),
        proximaTrocaData: t.proximaTrocaData!,
        situacao: situacaoTroca(t.proximaTrocaData!, hoje),
        envio: envio ? { status: envio.status, em: envio.criadoEm, erro: envio.erro } : null,
      };
    });
}

/** Quantas mensagens a oficina mandou neste mês (para acompanhar o custo). */
export async function enviadosNoMes(ator: Ator): Promise<number> {
  const empresaId = exigirAdmin(ator);
  const agora = new Date();
  const inicio = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), 1));
  return db.envioWhatsapp.count({ where: { empresaId, status: "ENVIADO", criadoEm: { gte: inicio } } });
}
