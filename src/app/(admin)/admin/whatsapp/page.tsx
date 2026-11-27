import type { Metadata } from "next";
import Link from "next/link";
import { ListaLembretes } from "@/components/lista-lembretes";
import { TituloPagina } from "@/components/titulo-pagina";
import { estiloBotao } from "@/components/ui/button";
import { exigirAdminSessao } from "@/lib/sessao";
import { custoEstimado, lerPeriodo, PERIODOS } from "@/lib/whatsapp";
import { ehDemonstracao } from "@/servicos/demonstracao-guarda";
import { enviadosNoMes, listarLembretes, obterConfig } from "@/servicos/whatsapp";

export const metadata: Metadata = { title: "WhatsApp" };
/** O envio de cada parte (até 100 mensagens) pode levar alguns segundos. */
export const maxDuration = 60;

export default async function PaginaWhatsapp({ searchParams }: { searchParams: Promise<{ periodo?: string }> }) {
  const ator = await exigirAdminSessao();
  const periodo = lerPeriodo((await searchParams).periodo);
  const [config, demo, linhas, noMes] = await Promise.all([obterConfig(ator), ehDemonstracao(ator.empresaId!), listarLembretes(ator, periodo), enviadosNoMes(ator)]);

  const aviso = demo
    ? "Na demonstração o WhatsApp fica desligado: os clientes são fictícios e nenhuma mensagem é enviada."
    : !config
      ? "Configure a conta do WhatsApp para enviar."
      : null;

  return (
    <>
      <TituloPagina
        titulo="WhatsApp"
        descricao="Lembrete da próxima troca de óleo pela API oficial do WhatsApp. Cada mensagem é cobrada pela Meta (cerca de R$ 0,035 no Brasil)."
        acoes={
          <Link href="/admin/whatsapp/configurar" className={estiloBotao({ variant: config ? "outline" : "default" })}>
            {config ? "Configuração" : "Configurar WhatsApp"}
          </Link>
        }
      />

      <p className="mb-4 text-muted-foreground">
        Neste mês: {noMes} {noMes === 1 ? "lembrete enviado" : "lembretes enviados"} (cerca de {custoEstimado(noMes)}). Entram os carros cuja última troca tem a próxima data no período. Cada
        troca recebe o lembrete uma vez só.
      </p>

      <nav aria-label="Período" className="mb-5 flex flex-wrap gap-2">
        {PERIODOS.map((p) => (
          <Link
            key={p.valor}
            href={`/admin/whatsapp?periodo=${p.valor}`}
            aria-current={p.valor === periodo ? "page" : undefined}
            className={estiloBotao({ variant: p.valor === periodo ? "default" : "outline", size: "sm" })}
          >
            {p.rotulo}
          </Link>
        ))}
      </nav>

      <ListaLembretes
        key={periodo}
        podeEnviar={!aviso}
        avisoBloqueio={aviso}
        linhas={linhas.map((l) => ({
          ...l,
          proximaTrocaData: l.proximaTrocaData.toISOString(),
          envio: l.envio ? { ...l.envio, em: l.envio.em.toISOString() } : null,
        }))}
      />
    </>
  );
}
