"use client";

import { useActionState } from "react";
import { enviarTesteWhatsappAction, salvarConfigWhatsappAction } from "@/acoes/whatsapp";
import { AlertaForm } from "@/components/alerta-form";
import { BotaoEnviar } from "@/components/botao-enviar";
import { CampoTexto } from "@/components/campos";
import type { EstadoForm } from "@/lib/formulario";

interface Config {
  phoneNumberId: string;
  tokenFinal: string;
  modeloLembrete: string;
  idioma: string;
}

export function FormConfigWhatsapp({ config, bloqueado }: { config: Config | null; bloqueado: boolean }) {
  const [estado, acao] = useActionState<EstadoForm, FormData>(salvarConfigWhatsappAction, {});
  const v = estado.valores ?? {};
  const e = estado.erros ?? {};
  return (
    <form action={acao} noValidate className="grid max-w-xl gap-4">
      <AlertaForm estado={estado} />
      <CampoTexto
        name="phoneNumberId"
        rotulo="Identificação do número de telefone"
        inputMode="numeric"
        autoComplete="off"
        defaultValue={v.phoneNumberId ?? config?.phoneNumberId}
        erros={e.phoneNumberId}
        dica="No painel da Meta: WhatsApp › Configuração da API. É um número comprido, diferente do telefone."
        disabled={bloqueado}
      />
      <CampoTexto
        name="token"
        rotulo="Token de acesso"
        type="password"
        autoComplete="off"
        spellCheck={false}
        erros={e.token}
        opcional={!!config}
        dica={
          config
            ? `Já tem um token salvo (termina em …${config.tokenFinal}). Deixe vazio para manter.`
            : "Use um token permanente de usuário do sistema, com a permissão whatsapp_business_messaging. Ele fica cifrado e nunca aparece de novo."
        }
        disabled={bloqueado}
      />
      <CampoTexto
        name="modeloLembrete"
        rotulo="Nome do modelo de lembrete"
        autoComplete="off"
        spellCheck={false}
        defaultValue={v.modeloLembrete ?? config?.modeloLembrete ?? "lembrete_troca_oleo"}
        erros={e.modeloLembrete}
        dica="Exatamente como foi aprovado na Meta."
        disabled={bloqueado}
      />
      <CampoTexto name="idioma" rotulo="Idioma do modelo" autoComplete="off" defaultValue={v.idioma ?? config?.idioma ?? "pt_BR"} erros={e.idioma} disabled={bloqueado} />
      <div>
        <BotaoEnviar textoEnviando="Conferindo na Meta…" disabled={bloqueado}>
          Conferir e salvar
        </BotaoEnviar>
      </div>
    </form>
  );
}

export function FormTesteWhatsapp({ bloqueado }: { bloqueado: boolean }) {
  const [estado, acao] = useActionState<EstadoForm, FormData>(enviarTesteWhatsappAction, {});
  return (
    <form action={acao} noValidate className="grid max-w-xl gap-4">
      <AlertaForm estado={estado} />
      <CampoTexto
        name="telefone"
        rotulo="Seu celular"
        type="tel"
        autoComplete="off"
        defaultValue={estado.valores?.telefone}
        erros={estado.erros?.telefone}
        dica="Com DDD. Recebe o lembrete com dados de exemplo (cobrado como uma mensagem)."
        disabled={bloqueado}
      />
      <div>
        <BotaoEnviar variant="outline" textoEnviando="Enviando…" disabled={bloqueado}>
          Enviar teste
        </BotaoEnviar>
      </div>
    </form>
  );
}
