-- AlterTable
ALTER TABLE "clientes" ADD COLUMN     "whatsappRecusado" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "config_whatsapp" (
    "empresaId" TEXT NOT NULL,
    "phoneNumberId" TEXT NOT NULL,
    "tokenCifrado" TEXT NOT NULL,
    "tokenFinal" TEXT NOT NULL,
    "modeloLembrete" TEXT NOT NULL DEFAULT 'lembrete_troca_oleo',
    "idioma" TEXT NOT NULL DEFAULT 'pt_BR',
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "config_whatsapp_pkey" PRIMARY KEY ("empresaId")
);

-- CreateTable
CREATE TABLE "envios_whatsapp" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "clienteId" TEXT NOT NULL,
    "veiculoId" TEXT NOT NULL,
    "trocaOleoId" TEXT,
    "tipo" TEXT NOT NULL DEFAULT 'LEMBRETE_TROCA',
    "status" TEXT NOT NULL,
    "mensagemId" TEXT,
    "erro" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "envios_whatsapp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "envios_whatsapp_empresaId_criadoEm_idx" ON "envios_whatsapp"("empresaId", "criadoEm");

-- CreateIndex
CREATE UNIQUE INDEX "envios_whatsapp_trocaOleoId_tipo_key" ON "envios_whatsapp"("trocaOleoId", "tipo");

-- AddForeignKey
ALTER TABLE "config_whatsapp" ADD CONSTRAINT "config_whatsapp_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "envios_whatsapp" ADD CONSTRAINT "envios_whatsapp_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "envios_whatsapp" ADD CONSTRAINT "envios_whatsapp_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "envios_whatsapp" ADD CONSTRAINT "envios_whatsapp_veiculoId_fkey" FOREIGN KEY ("veiculoId") REFERENCES "veiculos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "envios_whatsapp" ADD CONSTRAINT "envios_whatsapp_trocaOleoId_fkey" FOREIGN KEY ("trocaOleoId") REFERENCES "trocas_oleo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

