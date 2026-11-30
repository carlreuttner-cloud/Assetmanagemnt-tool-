-- CreateTable
CREATE TABLE "Anmeldeversuch" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "ip" TEXT,
    "erfolg" BOOLEAN NOT NULL,
    "grund" TEXT,
    "zeit" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Anmeldeversuch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Anmeldeversuch_email_zeit_idx" ON "Anmeldeversuch"("email", "zeit");

-- CreateIndex
CREATE INDEX "Anmeldeversuch_ip_zeit_idx" ON "Anmeldeversuch"("ip", "zeit");

-- CreateIndex
CREATE INDEX "Anmeldeversuch_zeit_idx" ON "Anmeldeversuch"("zeit");
