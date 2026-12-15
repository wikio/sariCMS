declare const templateValidation: {
  MAX_TEMPLATE_BYTES: number;
  MAX_TEMPLATE_OBJECTS: number;
  validateCanvasTemplate(template: unknown): { ok: boolean; error?: string; bytes?: number; objectCount?: number };
  validateTemplateMetadata(meta: unknown): { ok: boolean; error?: string };
};
export = templateValidation;
