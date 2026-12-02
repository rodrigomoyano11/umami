CREATE TABLE "business_profile_report" (
    "business_profile_report_id" UUID NOT NULL,
    "website_id" UUID NOT NULL,
    "business_name" VARCHAR(200) NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "imported_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metrics" JSONB NOT NULL,

    CONSTRAINT "business_profile_report_pkey" PRIMARY KEY ("business_profile_report_id")
);

CREATE UNIQUE INDEX "business_profile_report_website_period_key"
    ON "business_profile_report"("website_id", "start_date", "end_date");
