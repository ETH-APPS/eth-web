CREATE TABLE "CargoShippingRate" (
    "service" "ShippingMethod" NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'MANUAL',
    "fixedPrice" INTEGER,
    "options" JSONB NOT NULL DEFAULT '[]',
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CargoShippingRate_pkey" PRIMARY KEY ("service")
);

INSERT INTO "CargoShippingRate" ("service") VALUES ('FCL'), ('LCL'), ('AIR');
