# Brand-independent image generation

The selected Brand Kit profile is the only source of brand identity for an AI request. Profiles are saved independently in `upplai-design-studio-brand-profiles:v1`; the legacy Brand Kit entry is only a compatibility cache. A newly created profile starts with neutral colors, fonts, empty logo assets, and no inherited AI instructions.

The policy order is: global technical/safety/quality requirements, selected brand identity and permanent instructions, selected visual treatment, then the post-specific Design Prompt. Conflicts between a selected restricted style, structured brightness setting, custom treatment, and an explicit post request return an actionable `BRAND_CONFLICT` error. Source instructions are never shortened to resolve a conflict.

Available treatments are Brand Guided (the default), Bright & Luminous, Dark & Premium, Creative Freedom, and Custom. Bright means naturally illuminated and dimensional; it does not require white. Dark, colorful, monochrome, photographic, editorial, minimalist, luxury, 3D, and mixed-media artwork are valid. Background evaluation is diagnostic and does not reject an otherwise safe design because it is dark or non-white.

The UI stores custom visual instructions separately from the permanent Brand AI Instructions. Both accept up to 50,000 characters. The image prompt capacity guard still reports when the complete assembled request exceeds the selected model's supported context; no source field is silently trimmed.
