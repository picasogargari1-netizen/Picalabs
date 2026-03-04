import express from "express";
import { createServer as createViteServer } from "vite";
import Replicate from "replicate";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '50mb' }));

// Helper for exponential backoff
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// API Route to Start Video Generation (Non-blocking)
app.post("/api/generate-video", async (req, res) => {
  try {
    const { imageUrl, prompt, replicateToken } = req.body;
    
    const rToken = replicateToken || process.env.REPLICATE_API_TOKEN;

    if (!rToken) {
      return res.status(500).json({ error: "Replicate API token is required for video generation. Please add it in Settings." });
    }

    console.log("Starting video generation with Replicate (minimax/video-01)...");
    const localReplicate = new Replicate({ auth: rToken });
    
    // Create the prediction (non-blocking)
    const prediction = await localReplicate.predictions.create({
      model: "minimax/video-01",
      input: {
        first_frame_image: imageUrl,
        prompt: prompt
      }
    });

    // Return the prediction ID so the frontend can poll
    res.json({ id: prediction.id });
  } catch (error: any) {
    console.error("Video Generation Error:", error);
    let errorMessage = error.message || "Failed to start video generation";
    
    if (errorMessage.includes("429") || error.status === 429) {
      errorMessage = "Replicate rate limit exceeded. Please add a payment method to your Replicate account for higher limits, or wait a few minutes before trying again.";
    }
    
    res.status(500).json({ error: errorMessage });
  }
});

// API Route to Check Prediction Status
app.get("/api/check-video/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const replicateToken = req.headers['x-replicate-token'] as string;
    const rToken = replicateToken || process.env.REPLICATE_API_TOKEN;

    if (!rToken) {
      return res.status(500).json({ error: "Replicate API token is required." });
    }

    const localReplicate = new Replicate({ auth: rToken });
    const prediction = await localReplicate.predictions.get(id);

    if (prediction.status === "succeeded") {
      const videoUrl = Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
      return res.json({ status: "succeeded", videoUrl });
    } else if (prediction.status === "failed") {
      return res.json({ status: "failed", error: prediction.error || "Generation failed" });
    } else {
      return res.json({ status: prediction.status });
    }
  } catch (error: any) {
    console.error("Check Status Error:", error);
    res.status(500).json({ error: error.message || "Failed to check status" });
  }
});

// API Route to Proxy Video Download (to avoid CORS issues)
app.get("/api/proxy-video", async (req, res) => {
  try {
    const videoUrl = req.query.url as string;
    if (!videoUrl) return res.status(400).send("URL is required");

    const videoResponse = await fetch(videoUrl);
    if (!videoResponse.ok) throw new Error("Failed to download video");

    const contentType = videoResponse.headers.get('content-type');
    const buffer = Buffer.from(await videoResponse.arrayBuffer());
    
    res.setHeader('Content-Type', contentType || 'video/mp4');
    res.send(buffer);
  } catch (error: any) {
    res.status(500).send(error.message);
  }
});

// Vite middleware for development
async function setupVite() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static("dist"));
  }
}

setupVite();

// Start server if not running as a serverless function
if (process.env.NODE_ENV !== "production" || !process.env.VERCEL) {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

export default app;
