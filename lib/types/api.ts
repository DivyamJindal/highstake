import { z } from "zod";

export const discoverExecutiveSchema = z.object({
  name: z.string().min(2),
  company: z.string().min(2),
  linkedinUrl: z.string().url().optional().or(z.literal(""))
});

export const ingestSchema = z.object({
  mode: z.enum(["auto", "seeded"]).default("auto"),
  maxPages: z.number().int().min(1).max(20).optional()
});

export const createSessionSchema = z.object({
  executiveId: z.string().min(1),
  contextText: z.string().min(10),
  scenarioType: z.enum(["board_investor", "sales_pitch", "internal_proposal"]),
  userRole: z.string().max(100).optional().or(z.literal("")),
  selectedImageId: z.string().optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium")
});

export const selectAvatarSchema = z.object({
  imageId: z.string().min(1)
});

export const simulateTurnSchema = z.object({
  text: z.string().min(2)
});

export const callStartSchema = z.object({
  tavusApiKey: z.string().min(10).optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).optional()
});

export const patchPersonaSchema = z.object({
  riskTolerance: z.enum(["low", "medium", "high"]).optional(),
  communicationStyle: z.enum(["direct", "analytical", "collaborative"]).optional(),
  strategicPriorities: z.array(z.string().min(2)).min(1).max(8).optional(),
  typicalObjections: z.array(z.string().min(4)).min(1).max(10).optional(),
  evidenceExpectations: z.array(z.string().min(4)).min(1).max(10).optional(),
  pressureTraits: z.array(z.string().min(4)).min(1).max(10).optional(),
  summary: z.string().min(12).max(1200).optional(),
  customContext: z.string().min(6).max(1200).optional().or(z.literal("")),
  confidence: z.number().min(0).max(1).optional()
});

export const pinSessionSchema = z.object({
  pinned: z.boolean()
});

export const endCallSchema = z.object({
  conversationId: z.string().min(1).optional(),
  notes: z.string().min(4).max(4000).optional().or(z.literal(""))
});
