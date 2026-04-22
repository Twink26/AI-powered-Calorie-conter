// src/utils/analyzeFood.js

export async function analyzeFood(base64Image, mealType) {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 1000,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image",
                source: {
                  type: "base64",
                  media_type: "image/jpeg",
                  data: base64Image,
                },
              },
              {
                type: "text",
                text: `Analyze this food image and return ONLY a JSON object with this exact shape, no markdown, no extra text:
  {
    "items": [
      { "name": "Food name", "quantity": "e.g. 1 cup", "calories": 250 }
    ],
    "totalCalories": 250,
    "confidence": "high" | "medium" | "low",
    "notes": "brief note if needed"
  }`,
              },
            ],
          },
        ],
      }),
    });
  
    const data = await response.json();
    const text = data.content[0].text;
  
    try {
      return JSON.parse(text);
    } catch {
      
      const match = text.match(/\{[\s\S]*\}/);
      return match ? JSON.parse(match[0]) : null;
    }
  }