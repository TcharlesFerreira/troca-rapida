"use server";

import { revalidatePath } from "next/cache";
import type { EstadoForm } from "@/lib/formulario";
import { exigirAdminSessao } from "@/lib/sessao";
import { enviarLembretes, enviarTeste, marcarRecusa, removerConfig, salvarConfig, type ResultadoEnvio } from "@/servicos/whatsapp";
import { mensagemDeErro, tratarErro } from "./utils";

const texto = (formData: FormData, campo: string) => String(formData.get(campo) ?? "");

export async function salvarConfigWhatsappAction(_: EstadoForm, formData: FormData): Promise<EstadoForm> {
  try {
    const ator = await exigirAdminSessao();
    const conta = await salvarConfig(ator, {
      phoneNumberId: texto(formData, "phoneNumberId"),
      token: texto(formData, "token"),
      modeloLembrete: texto(formData, "modeloLembrete"),
      idioma: texto(formData, "idioma"),
    });
    revalidatePath("/admin/whatsapp", "layout");
    return { ok: true, mensagem: `Conta conferida na Meta e salva: ${conta}.` };
  } catch (erro) {
    // O token nunca volta para o formulário.
    const estado = tratarErro(erro);
    const valores = { phoneNumberId: texto(formData, "phoneNumberId"), modeloLembrete: texto(formData, "modeloLembrete"), idioma: texto(formData, "idioma") };
    return { ...estado, valores };
  }
}

export async function removerConfigWhatsappAction(): Promise<void> {
  const ator = await exigirAdminSessao();
  await removerConfig(ator);
  revalidatePath("/admin/whatsapp", "layout");
}

export async function enviarTesteWhatsappAction(_: EstadoForm, formData: FormData): Promise<EstadoForm> {
  try {
    const ator = await exigirAdminSessao();
    await enviarTeste(ator, texto(formData, "telefone"));
    return { ok: true, mensagem: "Mensagem de teste enviada. Confira no WhatsApp desse número." };
  } catch (erro) {
    return { ...tratarErro(erro), valores: { telefone: texto(formData, "telefone") } };
  }
}

export async function enviarLembretesAction(trocaIds: string[]): Promise<ResultadoEnvio | { erro: string }> {
  try {
    const ator = await exigirAdminSessao();
    const resultado = await enviarLembretes(ator, Array.isArray(trocaIds) ? trocaIds.map(String) : []);
    revalidatePath("/admin/whatsapp");
    return resultado;
  } catch (erro) {
    return { erro: mensagemDeErro(erro) };
  }
}

export async function marcarRecusaAction(formData: FormData): Promise<void> {
  const ator = await exigirAdminSessao();
  await marcarRecusa(ator, texto(formData, "clienteId"), texto(formData, "recusado") === "true");
  revalidatePath("/admin/whatsapp");
}
