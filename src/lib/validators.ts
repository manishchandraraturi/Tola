import { z } from "zod";

// P4-05: strict request-body validation for the write routes.
//
// Field names follow what the clients actually send (see src/components/tola):
//   POST /api/slips                -> { karigarId, weightGrams, purity, job,
//                                      dueDate, wastageAgreedPct, ... }
//   POST /api/slips/[id]/return    -> { pieceWeightGrams, scrapWeightGrams }
//   POST /api/payments/[id]/pay    -> { upiRef }

const MAX_GRAMS = 5000;

/** Any string Date.parse understands (the UI posts toISOString() values). */
const dateTimeString = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), "Enter a valid due date");

export const CreateSlipSchema = z.object({
  karigarId: z.string().min(1, "Choose a karigar").max(64),
  weightGrams: z
    .number()
    .positive("Gold issued must be more than 0 g")
    .max(MAX_GRAMS, `Gold issued cannot exceed ${MAX_GRAMS} g`),
  purity: z.string().min(1).max(16).default("22K"),
  dueDate: dateTimeString,
  job: z.string().min(1, "Describe the job").max(200, "Job cannot exceed 200 characters"),
  wastageAgreedPct: z
    .number()
    .min(0, "Agreed wastage cannot be negative")
    .max(25, "Agreed wastage cannot exceed 25%"),
  // P5-01: the rate both sides sign off on; 380 is the demo default.
  labourRatePerGram: z.number().positive().optional().default(380),
  // Optional extras carried by the issue form; kept so the route can still
  // read them from the raw body.
  isWedding: z.boolean().optional(),
  customerName: z.string().max(80).optional(),
  customerPhone: z.string().max(24).optional(),
  source: z.enum(["typed", "voice", "photo"]).optional(),
  photo: z.unknown().optional(),
});

export const ReturnSlipSchema = z.object({
  pieceWeightGrams: z
    .number()
    .positive("Enter the piece weight")
    .max(MAX_GRAMS, `Piece weight cannot exceed ${MAX_GRAMS} g`),
  scrapWeightGrams: z
    .number()
    .min(0, "Scrap weight cannot be negative")
    .max(MAX_GRAMS, `Scrap weight cannot exceed ${MAX_GRAMS} g`),
});

export const PayPaymentSchema = z.object({
  upiRef: z.string().regex(/^\d{12}$/, "The UPI reference is exactly 12 digits"),
});

export type CreateSlipInput = z.infer<typeof CreateSlipSchema>;
export type ReturnSlipInput = z.infer<typeof ReturnSlipSchema>;
export type PayPaymentInput = z.infer<typeof PayPaymentSchema>;
