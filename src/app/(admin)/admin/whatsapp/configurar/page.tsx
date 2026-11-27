import type { Metadata } from "next";
import Link from "next/link";
import { removerConfigWhatsappAction } from "@/acoes/whatsapp";
import { FormConfigWhatsapp, FormTesteWhatsapp } from "@/components/form-whatsapp";
import { TituloPagina } from "@/components/titulo-pagina";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { dataHoraBR } from "@/lib/formatar";
import { exigirAdminSessao } from "@/lib/sessao";
import { MODELO_SUGERIDO } from "@/lib/whatsapp";
import { ehDemonstracao } from "@/servicos/demonstracao-guarda";
import { obterConfig } from "@/servicos/whatsapp";

export const metadata: Metadata = { title: "Configurar WhatsApp" };

export default async function PaginaConfigurarWhatsapp() {
  const ator = await exigirAdminSessao();
  const [config, demo] = await Promise.all([obterConfig(ator), ehDemonstracao(ator.empresaId!)]);

  return (
    <div className="mx-auto max-w-4xl">
      <TituloPagina titulo="Configurar WhatsApp" descricao="Conta da oficina na API oficial do WhatsApp (Meta). Cada lembrete enviado é cobrado pela Meta na conta da oficina." />
      <p className="mb-6">
        <Link href="/admin/whatsapp" className="font-semibold text-primary underline underline-offset-4">
          Voltar aos lembretes
        </Link>
      </p>

      {demo && (
        <Alert variant="aviso" className="mb-6">
          Na demonstração o WhatsApp fica desligado: os clientes são fictícios e nenhuma mensagem é enviada.
        </Alert>
      )}

      <section aria-labelledby="passos" className="mb-8 rounded-lg border bg-card p-5">
        <h2 id="passos" className="mb-3 text-xl font-semibold">
          Antes de configurar, na Meta
        </h2>
        <ol className="grid list-decimal gap-2 pl-5">
          <li>
            Crie uma conta no{" "}
            <a href="https://business.facebook.com" target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">
              Meta Business
            </a>{" "}
            e um app do tipo Empresa em{" "}
            <a href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">
              developers.facebook.com
            </a>{" "}
            com o produto WhatsApp.
          </li>
          <li>Adicione o número da oficina. Ele não pode estar em uso no aplicativo do WhatsApp ao mesmo tempo, a não ser que a Meta ofereça a opção de usar os dois.</li>
          <li>Cadastre uma forma de pagamento na conta do WhatsApp Business.</li>
          <li>
            Crie um modelo de mensagem na categoria <strong>Utilidade</strong>, idioma <strong>Português (BR)</strong>, com o nome <code>lembrete_troca_oleo</code> e este texto:
            <blockquote className="mt-2 rounded-md border-l-4 border-primary bg-secondary px-4 py-3">{MODELO_SUGERIDO}</blockquote>
            <span className="text-sm text-muted-foreground">
              {"{{1}}"} nome do cliente, {"{{2}}"} carro, {"{{3}}"} placa, {"{{4}}"} data da próxima troca. Espere a Meta aprovar.
            </span>
          </li>
          <li>Gere um token permanente (Configurações do negócio › Usuários do sistema) com a permissão whatsapp_business_messaging.</li>
          <li>Só mande para quem aceitou receber mensagens da oficina pelo WhatsApp: é regra da Meta.</li>
        </ol>
      </section>

      <section aria-labelledby="conta" className="mb-8">
        <h2 id="conta" className="mb-1 text-xl font-semibold">
          Conta
        </h2>
        <p className="mb-4 text-muted-foreground">
          {config ? `Configurada. Última alteração em ${dataHoraBR(config.atualizadoEm)}.` : "Ainda não configurada."} Ao salvar, o sistema confere o número e o token na Meta.
        </p>
        <FormConfigWhatsapp config={config} bloqueado={demo} />
      </section>

      {config && (
        <>
          <section aria-labelledby="teste" className="mb-8">
            <h2 id="teste" className="mb-4 text-xl font-semibold">
              Testar
            </h2>
            <FormTesteWhatsapp bloqueado={demo} />
          </section>
          <section aria-labelledby="remover">
            <h2 id="remover" className="mb-2 text-xl font-semibold">
              Desligar
            </h2>
            <p className="mb-3 text-muted-foreground">Apaga o número e o token salvos. O histórico de envios continua.</p>
            <form action={removerConfigWhatsappAction}>
              <Button type="submit" variant="outline">
                Remover configuração
              </Button>
            </form>
          </section>
        </>
      )}
    </div>
  );
}
