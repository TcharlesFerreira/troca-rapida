/**
 * Copia UMA oficina (com clientes, carros, ordens, trocas e o histórico) de um banco para outro,
 * direto de banco para banco: os dados nunca passam pelo git nem por arquivo.
 *
 *   ORIGEM:  DATABASE_URL           (o banco do seu computador, já no .env)
 *   DESTINO: DESTINO_DATABASE_URL   (conexão DIRETA do banco novo; na Vercel/Neon é a DATABASE_URL_UNPOOLED)
 *
 *   npx tsx scripts/copiar-oficina.ts "Nome da oficina"              -> só confere e mostra as contagens
 *   npx tsx scripts/copiar-oficina.ts "Nome da oficina" --confirmar  -> copia
 *
 * O banco de destino precisa estar com as migrações aplicadas (o primeiro deploy na Vercel faz isso).
 * A base de óleo não é copiada: o destino tem a dele (do seed). As recomendações ligadas aos carros
 * são reencontradas por marca, modelo, motor e anos. Configuração e envios do WhatsApp não são copiados.
 * Nada de dado pessoal é impresso: só contagens.
 */
import { PrismaClient } from "@prisma/client";

const nomeEmpresa = process.argv[2]?.trim();
const confirmar = process.argv.includes("--confirmar");
const urlOrigem = process.env.DATABASE_URL;
const urlDestino = process.env.DESTINO_DATABASE_URL;

function lotes<T>(itens: T[], tamanho = 1000): T[][] {
  const saida: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) saida.push(itens.slice(i, i + tamanho));
  return saida;
}

async function main() {
  if (!nomeEmpresa) throw new Error('Informe o nome da oficina: npx tsx scripts/copiar-oficina.ts "Nome da oficina"');
  if (!urlOrigem || !urlDestino) throw new Error("Defina DATABASE_URL (origem) e DESTINO_DATABASE_URL (destino).");
  if (urlOrigem === urlDestino) throw new Error("Origem e destino são o mesmo banco.");

  const origem = new PrismaClient({ datasources: { db: { url: urlOrigem } } });
  const destino = new PrismaClient({ datasources: { db: { url: urlDestino } } });
  try {
    const empresas = await origem.empresa.findMany({ where: { nome: nomeEmpresa } });
    if (empresas.length !== 1) throw new Error(`Esperava 1 oficina com esse nome na origem, achei ${empresas.length}.`);
    const empresa = empresas[0]!;
    if (empresa.demonstracao) throw new Error("Essa é a oficina de demonstração: não é para copiar.");
    const empresaId = empresa.id;

    // --- Leitura da origem ---
    const [clientes, veiculos, ordens, pedidos] = await Promise.all([
      origem.cliente.findMany({ where: { empresaId } }),
      origem.veiculo.findMany({ where: { empresaId } }),
      origem.ordemServico.findMany({ where: { empresaId } }),
      origem.pedidoCarro.findMany({ where: { empresaId } }),
    ]);
    const ordemIds = ordens.map((o) => o.id);
    const clienteIds = clientes.map((c) => c.id);
    const [historico, trocas, solicitacoes] = await Promise.all([
      origem.historicoStatusOS.findMany({ where: { ordemServicoId: { in: ordemIds } } }),
      origem.trocaOleo.findMany({ where: { ordemServicoId: { in: ordemIds } } }),
      origem.solicitacaoVinculo.findMany({ where: { clienteId: { in: clienteIds } } }),
    ]);
    // Contas: administradores da oficina + contas de clientes ligadas aos cadastros ou com pedido de vínculo.
    const idsContasClientes = new Set([...clientes.map((c) => c.usuarioId), ...solicitacoes.map((s) => s.usuarioId)].filter((id): id is string => !!id));
    const usuarios = await origem.usuario.findMany({ where: { OR: [{ empresaId }, { id: { in: [...idsContasClientes] } }] } });
    if (usuarios.some((u) => u.papel === "SUPERADMIN")) throw new Error("Uma conta de superadministrador apareceu na cópia: pare e confira.");
    const idsUsuarios = new Set(usuarios.map((u) => u.id));

    // --- Recomendações: id da origem -> id do destino, pela chave marca/modelo/motor/anos ---
    const idsRec = [...new Set([...veiculos.map((v) => v.recomendacaoOleoId), ...trocas.map((t) => t.recomendacaoOleoId)].filter((id): id is string => !!id))];
    const chave = (r: { motor: string; anoInicial: number; anoFinal: number; modelo: { nome: string; marca: { nome: string } } }) =>
      [r.modelo.marca.nome, r.modelo.nome, r.motor, r.anoInicial, r.anoFinal].join("|").toLowerCase();
    const sel = { id: true, motor: true, anoInicial: true, anoFinal: true, modelo: { select: { nome: true, marca: { select: { nome: true } } } } } as const;
    const recOrigem = await origem.recomendacaoOleo.findMany({ where: { id: { in: idsRec } }, select: sel });
    const recDestino = await destino.recomendacaoOleo.findMany({ select: sel });
    const porChave = new Map(recDestino.map((r) => [chave(r), r.id]));
    const mapaRec = new Map(recOrigem.map((r) => [r.id, porChave.get(chave(r)) ?? null]));
    const semPar = [...mapaRec.values()].filter((v) => v === null).length;
    const rec = (id: string | null) => (id ? (mapaRec.get(id) ?? null) : null);

    // --- Conferências no destino ---
    const existentes = await destino.empresa.findMany({
      where: { OR: [{ id: empresaId }, { nome: nomeEmpresa }, ...(empresa.cnpj ? [{ cnpj: empresa.cnpj }] : [])] },
      select: { id: true, _count: { select: { usuarios: true, clientes: true, veiculos: true, ordens: true } } },
    });
    // Oficina vazia (a migração 20261118200000_empresas cria uma "Nunes Store" vazia em todo banco novo,
    // e o seed pode criar outra com EMPRESA_NOME) é substituída; com dados, a cópia para.
    const vazia = (e: (typeof existentes)[number]) => Object.values(e._count).every((n) => n === 0);
    if (existentes.some((e) => !vazia(e))) throw new Error("O destino já tem essa oficina com dados (mesmo id, nome ou CNPJ). Nada foi copiado.");
    const substituir = existentes.map((e) => e.id);
    const emails = usuarios.map((u) => u.email);
    const cpfs = usuarios.map((u) => u.cpf).filter((c): c is string => !!c);
    const conflitos = await destino.usuario.count({ where: { OR: [{ id: { in: [...idsUsuarios] } }, { email: { in: emails } }, { cpf: { in: cpfs } }] } });
    if (conflitos) throw new Error(`${conflitos} conta(s) da oficina já existem no destino (mesmo e-mail ou CPF). Nada foi copiado.`);

    console.log("Oficina encontrada. A copiar:");
    console.table({
      contas: usuarios.length,
      clientes: clientes.length,
      veiculos: veiculos.length,
      ordens: ordens.length,
      historicoStatus: historico.length,
      trocasOleo: trocas.length,
      vinculos: solicitacoes.length,
      carrosPedidos: pedidos.length,
      recomendacoesSemParNoDestino: semPar,
    });
    if (!confirmar) {
      console.log("Só conferência. Para copiar de verdade, rode de novo com --confirmar.");
      return;
    }

    // --- Cópia (tudo ou nada) ---
    await destino.$transaction(
      async (tx) => {
        if (substituir.length) await tx.empresa.deleteMany({ where: { id: { in: substituir } } });
        await tx.empresa.create({ data: empresa });
        for (const l of lotes(usuarios)) await tx.usuario.createMany({ data: l });
        for (const l of lotes(clientes)) await tx.cliente.createMany({ data: l });
        for (const l of lotes(veiculos.map((v) => ({ ...v, recomendacaoOleoId: rec(v.recomendacaoOleoId) })))) await tx.veiculo.createMany({ data: l });
        for (const l of lotes(ordens)) await tx.ordemServico.createMany({ data: l });
        for (const l of lotes(historico.map((h) => ({ ...h, porId: h.porId && idsUsuarios.has(h.porId) ? h.porId : null })))) await tx.historicoStatusOS.createMany({ data: l });
        for (const l of lotes(trocas.map((t) => ({ ...t, recomendacaoOleoId: rec(t.recomendacaoOleoId) })))) await tx.trocaOleo.createMany({ data: l });
        for (const l of lotes(solicitacoes)) await tx.solicitacaoVinculo.createMany({ data: l });
        for (const l of lotes(pedidos)) await tx.pedidoCarro.createMany({ data: l });
      },
      { timeout: 300_000, maxWait: 30_000 },
    );

    const conferir = await Promise.all([
      destino.cliente.count({ where: { empresaId } }),
      destino.veiculo.count({ where: { empresaId } }),
      destino.ordemServico.count({ where: { empresaId } }),
      destino.trocaOleo.count({ where: { ordemServico: { empresaId } } }),
    ]);
    console.log("Copiado. No destino agora:", { clientes: conferir[0], veiculos: conferir[1], ordens: conferir[2], trocas: conferir[3] });
  } finally {
    await Promise.all([origem.$disconnect(), destino.$disconnect()]);
  }
}

main().catch((erro: unknown) => {
  // Erro do Prisma pode trazer os dados da linha: mostra só o código.
  const codigo = (erro as { code?: string } | null)?.code;
  const ehPrisma = (erro as { name?: string } | null)?.name?.startsWith("PrismaClient");
  console.error("Erro:", ehPrisma ? `banco recusou (código ${codigo ?? "desconhecido"})` : erro instanceof Error ? erro.message : "desconhecido");
  process.exit(1);
});
