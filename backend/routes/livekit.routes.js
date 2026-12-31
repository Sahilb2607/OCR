import express from "express";
import dotenv from "dotenv";
import { randomUUID } from "node:crypto";
dotenv.config();
import {
  AccessToken,
  LiveKitAPI
} from "livekit-server-sdk";

const router = express.Router();

const AGENT_NAME =
  process.env.LIVEKIT_AGENT_NAME || "ocr-voice-agent";

const livekitApi = new LiveKitAPI();

router.post("/token", async (req, res) => {

  try {

    const roomName = `ocr-room-${randomUUID()}`;

    const identity = `ocr-user-${randomUUID()}`;


    const accessToken = new AccessToken(

      process.env.LIVEKIT_API_KEY,

      process.env.LIVEKIT_API_SECRET,

      {
        identity,
        ttl: "10m"
      }

    );

    accessToken.addGrant({

      roomJoin: true,

      room: roomName,

      canPublish: true,

      canSubscribe: true

    });


    const token = await accessToken.toJwt();

    await livekitApi.agentDispatch.createDispatch(

      roomName,

      AGENT_NAME,

      {
        metadata: JSON.stringify({})
      }

    );

    return res.status(200).json({

      success: true,

      token,

      serverUrl: process.env.LIVEKIT_URL,

      roomName

    });

  } catch (error) {

    console.error("LiveKit token error:", error);

    return res.status(500).json({

      success: false,

      message: "Unable to start voice assistant."

    });

  }

});

export default router;