"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { enviarLembretesAction, marcarRecusaAction } from "@/acoes/whatsapp";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { dataBR, dataHoraBR, telefoneBR } from "@/lib/formatar";
import { custoEstimado, MAX_POR_ENVIO } from "@/lib/whatsapp";

export interface LinhaLembrete {
  trocaId: string;
  clienteId: string;
  cliente: string;
  telefone: string | null;
  podeReceber: boolean;
  motivo: string | null;
  carro: string;
  placa: string;
  proximaTrocaData: string;
  situacao: string;
  envio: { status: string; em: string; erro: string | null } | null;
}

interface Resumo {
  enviados: number;
  erros: number;
  pulados: number;
  mensagens: string[];
  interrompido: boolean;
}

const jaEnviado = (l: LinhaLembrete) => l.envio?.status === "ENVIADO";

export function ListaLembretes({ linhas, podeEnviar, avisoBloqueio }: { linhas: LinhaLembrete[]; podeEnviar: boolean; avisoBloqueio: string | null }) {
  const router = useRouter();
  const disponiveis = useMemo(() => linhas.filter((l) => l.podeReceber && !jaEnviado(l)), [linhas]);
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set());
  const [enviando, setEnviando] = useState(false);
  const [progresso, setProgresso] = useState<string | null>(null);
  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [, iniciar] = useTransition();

  const escolhidos = disponiveis.filter((l) => marcados.has(l.trocaId)).map((l) => l.trocaId);
  const todos = disponiveis.length > 0 && escolhidos.length === disponiveis.length;

  function alternar(id: string) {
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  async function enviar() {
    if (escolhidos.length === 0) return;
    const ok = window.confirm(
      `Mandar o lembrete pelo WhatsApp para ${escolhidos.length} ${escolhidos.length === 1 ? "cliente" : "clientes"}? A Meta cobra cerca de ${custoEstimado(escolhidos.length)}.`,
    );
    if (!ok) return;
    setEnviando(true);
    setErro(null);
    setResumo(null);
    const total: Resumo = { enviados: 0, erros: 0, pulados: 0, mensagens: [], interrompido: false };
    // Em partes de MAX_POR_ENVIO: cada parte cabe no tempo de uma requisição.
    for (let i = 0; i < escolhidos.length; i += MAX_POR_ENVIO) {
      setProgresso(`Enviando ${Math.min(i + MAX_POR_ENVIO, escolhidos.length)} de ${escolhidos.length}…`);
      const r = await enviarLembretesAction(escolhidos.slice(i, i + MAX_POR_ENVIO));
      if ("erro" in r) {
        setErro(r.erro);
        break;
      }
      total.enviados += r.enviados;
      total.erros += r.erros;
      total.pulados += r.pulados;
      for (const m of r.mensagens) if (!total.mensagens.includes(m)) total.mensagens.push(m);
      if (r.interrompido) {
        total.interrompido = true;
        break;
      }
    }
    setResumo(total);
    setProgresso(null);
    setEnviando(false);
    setMarcados(new Set());
    iniciar(() => router.refresh());
  }

  if (linhas.length === 0) {
    return <p className="rounded-lg border bg-card p-6 text-muted-foreground">Nenhuma troca de óleo neste período.</p>;
  }

  return (
    <div className="grid gap-4">
      {avisoBloqueio && <Alert variant="aviso">{avisoBloqueio}</Alert>}
      {erro && <Alert variant="erro">{erro}</Alert>}
      {resumo && (
        <Alert variant={resumo.erros ? "aviso" : "sucesso"}>
          <p className="font-semibold">
            {resumo.enviados} {resumo.enviados === 1 ? "lembrete enviado" : "lembretes enviados"}
            {resumo.erros ? `, ${resumo.erros} com erro` : ""}
            {resumo.pulados ? `, ${resumo.pulados} não enviados` : ""}.
          </p>
          {resumo.interrompido && <p>O envio parou porque o problema vale para todos os clientes. Corrija e envie o restante.</p>}
          {resumo.mensagens.map((m) => (
            <p key={m}>{m}</p>
          ))}
        </Alert>
      )}

      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3">
        <label className="inline-flex min-h-11 items-center gap-2 font-semibold">
          <input
            type="checkbox"
            className="size-5"
            checked={todos}
            disabled={!podeEnviar || disponiveis.length === 0 || enviando}
            onChange={() => setMarcados(todos ? new Set() : new Set(disponiveis.map((l) => l.trocaId)))}
          />
          Marcar todos ({disponiveis.length})
        </label>
        <span className="text-muted-foreground" aria-live="polite">
          {progresso ?? (escolhidos.length ? `${escolhidos.length} escolhidos · cerca de ${custoEstimado(escolhidos.length)}` : "Nenhum escolhido")}
        </span>
        <Button type="button" className="ml-auto" disabled={!podeEnviar || escolhidos.length === 0 || enviando} onClick={enviar}>
          {enviando ? "Enviando…" : "Enviar lembrete"}
        </Button>
      </div>

      <ul className="grid gap-2">
        {linhas.map((l) => {
          const marcavel = podeEnviar && l.podeReceber && !jaEnviado(l) && !enviando;
          const idCaixa = `lembrete-${l.trocaId}`;
          return (
            <li key={l.trocaId} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-card p-3">
              <input
                id={idCaixa}
                type="checkbox"
                className="size-5"
                checked={marcados.has(l.trocaId) && marcavel}
                disabled={!marcavel}
                onChange={() => alternar(l.trocaId)}
                aria-describedby={`${idCaixa}-info`}
              />
              <label htmlFor={idCaixa} className="min-w-0 flex-1">
                <span className="block font-semibold">{l.cliente}</span>
                <span id={`${idCaixa}-info`} className="block text-sm text-muted-foreground">
                  {l.carro} · {l.placa} · {telefoneBR(l.telefone)} · próxima troca {dataBR(l.proximaTrocaData)} ({l.situacao})
                </span>
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {l.envio?.status === "ENVIADO" && <Badge variant="sucesso">Enviado em {dataHoraBR(l.envio.em)}</Badge>}
                {l.envio?.status === "ERRO" && (
                  <Badge variant="perigo" title={l.envio.erro ?? undefined}>
                    Erro em {dataHoraBR(l.envio.em)}
                  </Badge>
                )}
                {l.motivo && <Badge variant="contorno">{l.motivo}</Badge>}
                {l.telefone && (
                  <form action={marcarRecusaAction}>
                    <input type="hidden" name="clienteId" value={l.clienteId} />
                    <input type="hidden" name="recusado" value={l.motivo === "Pediu para não receber" ? "false" : "true"} />
                    <Button type="submit" variant="ghost" size="sm" disabled={enviando}>
                      {l.motivo === "Pediu para não receber" ? "Voltar a enviar" : "Não enviar mais"}
                    </Button>
                  </form>
                )}
              </div>
              {l.envio?.status === "ERRO" && l.envio.erro && <p className="w-full text-sm text-destructive">{l.envio.erro}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
