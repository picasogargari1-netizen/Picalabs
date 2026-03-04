import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export interface GenerationOptions {
  category: string;
  targetAudience: string;
  useCase: string;
  // Clothing specific
  fitType?: string;
  season?: string;
  genderAge?: string;
  // Visuals
  background: string;
  customBackground?: string;
  lighting: string;
  mood: string;
  // Scene
  modelPreference: string;
  ethnicity?: string;
  skinTone?: string;
  ageRange?: string;
  poseType?: string;
  expression?: string;
  composition: string;
}

export interface GenerationResult {
  imageUrl: string;
  angle: string;
}

const ANGLES = ["Front View", "45-degree Angle", "Side View", "Close-up Detail"];

export async function enhanceProductImage(
  base64Image: string,
  options: GenerationOptions
): Promise<GenerationResult[]> {
  const cleanBase64 = base64Image.split(',')[1] || base64Image;

  const results: GenerationResult[] = [];

  // We'll make 4 calls to get 4 different angles
  const generationPromises = ANGLES.map(async (angle) => {
    const prompt = constructPrompt(options, angle);
    
    try {
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-image",
        contents: {
          parts: [
            {
              inlineData: {
                data: cleanBase64,
                mimeType: "image/png",
              },
            },
            {
              text: prompt,
            },
          ],
        },
      });

      let imageUrl = "";
      for (const part of response.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          imageUrl = `data:image/png;base64,${part.inlineData.data}`;
          break;
        }
      }

      if (imageUrl) {
        return { imageUrl, angle };
      }
      return null;
    } catch (error) {
      console.error(`Error generating angle ${angle}:`, error);
      return null;
    }
  });

  const resolvedResults = await Promise.all(generationPromises);
  return resolvedResults.filter((r): r is GenerationResult => r !== null);
}

export function constructPrompt(options: GenerationOptions, angle: string): string {
  const {
    category, targetAudience, useCase, fitType, season, genderAge,
    background, customBackground, lighting, mood,
    modelPreference, ethnicity, skinTone, ageRange, poseType, expression, composition
  } = options;

  let prompt = `Transform this product image into a professional ecommerce photo. 
The product is a ${category} targeted at ${targetAudience} for ${useCase} use. `;

  if (category.toLowerCase().includes('cloth')) {
    prompt += `It is a ${fitType} fit, suitable for the ${season} season, designed for ${genderAge}. `;
  }

  prompt += `\n\n**Visual Style:**
- Background: ${background === 'custom' ? customBackground : background}
- Lighting: ${lighting}
- Mood/Theme: ${mood}
- Composition: ${composition}
- Camera Angle: ${angle}

**Scene Details:**
`;

  if (modelPreference !== 'no-model') {
    prompt += `- Include a ${modelPreference} model.
- Ethnicity: ${ethnicity || 'Any'}
- Skin Tone: ${skinTone || 'Natural'}
- Age Range: ${ageRange || 'Adult'}
- Pose: ${poseType || 'Natural'}
- Expression: ${expression || 'Neutral'}
`;
  } else {
    prompt += `- No human model. Focus entirely on the product in a ${composition} scene.
`;
  }

  prompt += `\n**Instructions:**
1. Maintain the exact product details from the original image.
2. Apply professional ecommerce best practices for lighting and realism.
3. Ensure high-end studio quality suitable for a premium brand website.
4. The final image should be a ${angle} of the product.`;

  return prompt;
}
