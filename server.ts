import express from "express";
import { createServer as createViteServer } from "vite";
import Replicate from "replicate";
import dotenv from "dotenv";

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '50mb' }));

  // Helper for exponential backoff
  const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

  const runWithRetry = async (replicate: Replicate, model: any, input: any, maxRetries = 3) => {
    let lastError: any;
    for (let i = 0; i < maxRetries; i++) {
      try {
        return await replicate.run(model, { input });
      } catch (error: any) {
        lastError = error;
        // If it's a rate limit error (429), wait and retry
        if (error.message?.includes("429") || error.status === 429) {
          const waitTime = Math.pow(2, i) * 2000 + Math.random() * 1000;
          console.warn(`Rate limited by Replicate. Retrying in ${Math.round(waitTime)}ms... (Attempt ${i + 1}/${maxRetries})`);
          await sleep(waitTime);
          continue;
        }
        // For other errors, throw immediately unless it's a transient network issue
        throw error;
      }
    }
    throw lastError;
  };

  // API Route for Video Generation
  app.post("/api/generate-video", async (req, res) => {
    try {
      const { imageUrl, prompt, replicateToken } = req.body;
      
      const rToken = replicateToken || process.env.REPLICATE_API_TOKEN;

      if (!rToken) {
        return res.status(500).json({ error: "Replicate API token is required for video generation. Please add it in Settings." });
      }

      try {
        console.log("Starting video generation with Replicate (Wan 2.1)...");
        const localReplicate = new Replicate({ auth: rToken });
        
        let output;
        // Using minimax/video-01 as requested
        output = await runWithRetry(
          localReplicate,
          "minimax/video-01",
          {
            first_frame_image: imageUrl,
            prompt: prompt
          }
        );

        const videoUrl = Array.isArray(output) ? output[0] : output;
        console.log(`Replicate generation complete. Downloading video from: ${videoUrl}`);
        const videoResponse = await fetch(videoUrl);
        
        if (!videoResponse.ok) {
          throw new Error(`Failed to download video from Replicate: ${videoResponse.statusText}`);
        }

        const contentType = videoResponse.headers.get('content-type');
        const buffer = Buffer.from(await videoResponse.arrayBuffer());
        
        res.setHeader('Content-Type', contentType || 'video/mp4');
        return res.send(buffer);
      } catch (replicateError: any) {
        console.error("Replicate failed:", replicateError.message);
        throw replicateError;
      }

    } catch (error: any) {
      console.error("Video Generation Error:", error);
      let errorMessage = error.message || "Failed to generate video";
      
      if (errorMessage.includes("429") || error.status === 429) {
        errorMessage = "Replicate rate limit exceeded. Please add a payment method to your Replicate account for higher limits, or wait a few minutes before trying again.";
      }
      
      res.status(500).json({ error: errorMessage });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static("dist"));
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
