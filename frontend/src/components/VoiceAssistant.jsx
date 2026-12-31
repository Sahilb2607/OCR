
import { useEffect, useRef, useState } from "react";

import {
  Room,
  RoomEvent,
  Track
} from "livekit-client";

import {
  Mic,
  MicOff,
  PhoneOff,
  Loader2,
  Bot,
  User,
  MessageSquare,
  Send
} from "lucide-react";

const API_URL =
  import.meta.env.VITE_API_BASE_URL2
  

export default function VoiceAssistant() {
  const roomRef = useRef(null);
  const audioContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const pendingMuteRef = useRef(false);
  const userTurnPendingRef = useRef(false);

  const [connected, setConnected] = useState(false);
  const [assistantConnected, setAssistantConnected] = useState(false);
  const [assistantReady, setAssistantReady] = useState(false);
  const [muted, setMuted] = useState(false);
  const [pendingMute, setPendingMute] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("Disconnected");
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [sendingChat, setSendingChat] = useState(false);
  const [error, setError] = useState("");
  const voiceEnabledRef = useRef(false);

  // Automatically scroll to the latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth"
    });
  }, [messages]);

  const muteMicrophone = async (room) => {
    await room.localParticipant.setMicrophoneEnabled(false);
    voiceEnabledRef.current = false;
    pendingMuteRef.current = false;
    userTurnPendingRef.current = false;
    setPendingMute(false);
    setMuted(true);
    setStatus("Microphone muted");
  };

  // Connect to LiveKit
  const connectAssistant = async (enableVoice) => {
    try {
      setLoading(true);
      setError("");
      setAssistantConnected(false);
      setAssistantReady(false);
      voiceEnabledRef.current = enableVoice;
      pendingMuteRef.current = false;
      userTurnPendingRef.current = false;
      setPendingMute(false);
      setStatus(enableVoice ? "Connecting voice..." : "Connecting chat...");
      console.info("[VoiceAssistant] Requesting a LiveKit room token");

      const response = await fetch(
        `${API_URL}/token`,
        {
          method: "POST"
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.message || "Unable to connect"
        );
      }

      console.info("[VoiceAssistant] Token received; joining room");

      const room = new Room({
        adaptiveStream: true,
        dynacast: true
      });

      roomRef.current = room;

      room.on(RoomEvent.ParticipantConnected, (participant) => {
        console.info("[VoiceAssistant] Remote participant joined");
        setAssistantConnected(true);
        const isAssistantReady =
          participant.attributes["lk.agent.state"] === "listening";
        setAssistantReady(isAssistantReady);
        setStatus(isAssistantReady
          ? voiceEnabledRef.current
            ? "Assistant ready. Listening..."
            : "Chat ready. Type a message."
          : "Assistant starting...");
      });

      room.on(
        RoomEvent.ParticipantAttributesChanged,
        (changedAttributes, participant) => {
          if (
            participant.identity === room.localParticipant.identity ||
            changedAttributes["lk.agent.state"] !== "listening"
          ) {
            return;
          }

          setAssistantReady(true);
          setStatus(voiceEnabledRef.current
            ? "Assistant ready. Listening..."
            : "Chat ready. Type a message.");
        }
      );

      room.on(RoomEvent.ParticipantDisconnected, () => {
        const isAssistantConnected = room.remoteParticipants.size > 0;
        console.info(
          isAssistantConnected
            ? "[VoiceAssistant] Remote participant left"
            : "[VoiceAssistant] Assistant left the room",
        );
        setAssistantConnected(isAssistantConnected);
        if (!isAssistantConnected) {
          setAssistantReady(false);
          setStatus("Assistant disconnected");
        }
      });

      room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        if (
          speakers.some(
            (speaker) =>
              speaker.identity === room.localParticipant.identity,
          )
        ) {
          userTurnPendingRef.current = true;
        }
      });

      // Receive AI audio
      room.on(
        RoomEvent.TrackSubscribed,
        (track) => {
          if (track.kind === Track.Kind.Audio) {
            console.info("[VoiceAssistant] Assistant audio track subscribed");
            const audio = track.attach();

            audio.autoplay = true;

            audioContainerRef.current?.appendChild(
              audio
            );
          }
        }
      );

      // Remove audio when unsubscribed
      room.on(
        RoomEvent.TrackUnsubscribed,
        (track) => {
          track.detach().forEach((element) => {
            element.remove();
          });
        }
      );

      // Receive user and AI transcripts
      
// Keep track of transcript segments
room.registerTextStreamHandler(
  "lk.transcription",
  async (reader, participantInfo) => {
    try {
      const participantIdentity = participantInfo.identity;
      const attributes = reader.info?.attributes || {};
      const segmentId =
        attributes["lk.segment_id"] || reader.info.id;
      const userTranscriptIsFinal =
        attributes["lk.transcription_final"] === "true";

      const isUser =
        participantIdentity === room.localParticipant.identity;

      const role = isUser ? "user" : "assistant";
      if (isUser) {
        userTurnPendingRef.current = !userTranscriptIsFinal;
      }

      const messageId = `${participantIdentity}-${segmentId}`;
      let streamText = "";

      for await (const chunk of reader) {
        streamText += chunk;

        setMessages((previous) => {
          const existing = previous.find(
            (message) => message.id === messageId
          );
          const message = {
            id: messageId,
            role,
            text: isUser
              ? streamText
              : `${existing?.text || ""}${chunk}`,
            final: false,
          };

          if (existing) {
            return previous.map((item) =>
              item.id === messageId ? message : item
            );
          }

          return [...previous, message];
        });
      }

      if (!streamText.trim()) return;

      const isFinal = isUser ? userTranscriptIsFinal : true;
      setMessages((previous) =>
        previous.map((message) =>
          message.id === messageId
            ? { ...message, final: isFinal }
            : message
        )
      );

      console.info("[VoiceAssistant] Transcript received", {
        role,
        final: isFinal,
        characters: streamText.trim().length,
      });

      if (isUser && userTranscriptIsFinal && pendingMuteRef.current) {
        await muteMicrophone(room);
      }

    } catch (error) {
      console.error("Transcription error:", error);
      setError("Unable to finish processing the voice transcript.");
    }
  }
);

      room.on(RoomEvent.Disconnected, () => {
        setConnected(false);
        setAssistantConnected(false);
        setAssistantReady(false);
        setAssistantReady(false);
        voiceEnabledRef.current = false;
        setMuted(false);
        setLoading(false);
        setStatus("Disconnected");
        pendingMuteRef.current = false;
        userTurnPendingRef.current = false;
        setPendingMute(false);
        roomRef.current = null;
      });

      // Connect room
      await room.connect(
        data.serverUrl,
        data.token
      );
      console.info("[VoiceAssistant] Joined LiveKit room");

      const isAssistantConnected = room.remoteParticipants.size > 0;
      const isAssistantReady = Array.from(
        room.remoteParticipants.values(),
      ).some(
        (participant) =>
          participant.attributes["lk.agent.state"] === "listening",
      );
      setAssistantConnected(isAssistantConnected);
      setAssistantReady(isAssistantReady);

      if (enableVoice) {
        await room.localParticipant.setMicrophoneEnabled(true);
      }

      setConnected(true);
      setMuted(!enableVoice);
      setStatus(
        !isAssistantConnected
          ? "Waiting for assistant..."
          : !isAssistantReady
            ? "Assistant starting..."
          : enableVoice
            ? "Assistant ready. Listening..."
            : "Chat ready. Type a message."
      );
      console.info(
        isAssistantConnected
          ? "[VoiceAssistant] Assistant is in the room"
          : "[VoiceAssistant] No assistant worker joined the room",
      );

    } catch (error) {
      console.error("[VoiceAssistant] Connection failed", error);
      voiceEnabledRef.current = false;

      setError(error.message);
      setStatus("Connection failed");

      if (roomRef.current) {
        await roomRef.current.disconnect();
        roomRef.current = null;
      }

      setConnected(false);
      setAssistantConnected(false);

    } finally {
      setLoading(false);
    }
  };

  const connectVoice = () => connectAssistant(true);
  const connectChat = () => connectAssistant(false);

  const handleSendChat = async (event) => {
    event.preventDefault();

    const text = chatInput.trim();
    const room = roomRef.current;

    if (!text || !room || !connected || !assistantReady) return;

    try {
      setSendingChat(true);
      setError("");
      await room.localParticipant.sendText(text, { topic: "lk.chat" });

      setMessages((previous) => [
        ...previous,
        {
          id: `chat-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          role: "user",
          text,
          final: true,
        },
      ]);
      setChatInput("");
      console.info("[VoiceAssistant] Chat message sent", {
        characters: text.length,
      });
    } catch (error) {
      console.error("[VoiceAssistant] Unable to send chat message", error);
      setError("Unable to send your message. Please try again.");
    } finally {
      setSendingChat(false);
    }
  };

  // Mute / unmute microphone
  const toggleMicrophone = async () => {
    const room = roomRef.current;

    if (!room || !connected) return;

    try {
      if (pendingMuteRef.current) {
        await muteMicrophone(room);
        return;
      }

      const nextMuted = !muted;

      if (
        nextMuted &&
        (room.localParticipant.isSpeaking ||
          userTurnPendingRef.current)
      ) {
        pendingMuteRef.current = true;
        setPendingMute(true);
        setStatus("Will mute after your sentence is transcribed...");
        return;
      }

      await room.localParticipant
        .setMicrophoneEnabled(!nextMuted);
      voiceEnabledRef.current = !nextMuted;
      console.info(
        nextMuted
          ? "[VoiceAssistant] Microphone muted"
          : "[VoiceAssistant] Microphone enabled",
      );

      pendingMuteRef.current = false;
      userTurnPendingRef.current = false;
      setPendingMute(false);
      setMuted(nextMuted);

      setStatus(
        nextMuted
          ? "Microphone muted"
          : assistantConnected
            ? assistantReady
              ? "Listening..."
              : "Assistant starting..."
            : "Waiting for assistant..."
      );

    } catch (error) {
      console.error("Microphone error:", error);
      setError("Unable to change microphone.");
    }
  };

  // End entire conversation
  const endConversation = async () => {
    const room = roomRef.current;

    if (!room) return;

    try {
      setStatus("Ending conversation...");
      voiceEnabledRef.current = false;
      pendingMuteRef.current = false;
      userTurnPendingRef.current = false;
      setPendingMute(false);

      await room.localParticipant
        .setMicrophoneEnabled(false);

      await room.disconnect();

      roomRef.current = null;

      setConnected(false);
      setAssistantConnected(false);
      setAssistantReady(false);
      setMuted(false);
      setStatus("Disconnected");

    } catch (error) {
      console.error(error);
      setError("Unable to end conversation.");
    }
  };

  return (
    <div className="w-full max-w-xl rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">

      {/* Header */}
      <div className="mb-5 flex items-center gap-3">

        <div className="rounded-xl bg-violet-100 p-3">
          <Mic className="h-6 w-6 text-violet-600" />
        </div>

        <div className="flex-1">
          <h2 className="font-semibold text-gray-900">
            OCR Voice Assistant
          </h2>

          <p className="text-sm text-gray-500">
            Talk to your AI document assistant
          </p>
        </div>

        {connected && (
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              assistantReady
                ? "bg-green-100 text-green-700"
                : "bg-amber-100 text-amber-700"
            }`}
          >
            {assistantReady
              ? "Assistant ready"
              : assistantConnected
                ? "Assistant starting"
                : "Waiting for assistant"}
          </span>
        )}

      </div>

      {connected && !assistantConnected && (
        <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          The assistant worker is not running. Open another terminal in{" "}
          <code className="font-semibold">backend</code> and run{" "}
          <code className="font-semibold">npm run dev:agent</code>.
        </p>
      )}

      {/* Connection status */}
      <div className="mb-4 flex items-center justify-center gap-2 rounded-xl bg-gray-50 p-3">

        {loading ? (
          <Loader2 className="h-5 w-5 animate-spin text-violet-600" />
        ) : connected ? (
          muted ? (
            <MicOff className="h-5 w-5 text-orange-500" />
          ) : (
            <Mic className="h-5 w-5 text-green-600" />
          )
        ) : (
          <MicOff className="h-5 w-5 text-gray-400" />
        )}

        <span className="text-sm font-medium text-gray-700">
          {status}
        </span>

      </div>

      {/* Conversation transcript */}
      <div className="mb-5 h-72 space-y-4 overflow-y-auto rounded-xl border border-gray-100 bg-gray-50 p-4">

        {!connected && messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center text-center">

            <Bot className="mb-3 h-10 w-10 text-gray-300" />

            <p className="font-medium text-gray-600">
              Your conversation will appear here
            </p>

            <p className="mt-1 text-xs text-gray-400">
              Start talking to your OCR assistant
            </p>

          </div>
        )}

        {messages.map((message) => (
          <div
            key={message.id}
            className={`flex gap-2 ${
              message.role === "user"
                ? "justify-end"
                : "justify-start"
            }`}
          >

            {message.role === "assistant" && (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-100">
                <Bot className="h-4 w-4 text-violet-600" />
              </div>
            )}

            <div
              className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm ${
                message.role === "user"
                  ? "bg-violet-600 text-white"
                  : "border border-gray-100 bg-white text-gray-800"
              }`}
            >

              <p className="mb-1 text-xs font-semibold opacity-70">
                {message.role === "user"
                  ? "You"
                  : "AI Assistant"}
              </p>

              <p className="whitespace-pre-wrap">
                {message.text}
              </p>

            </div>

            {message.role === "user" && (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-100">
                <User className="h-4 w-4 text-blue-600" />
              </div>
            )}

          </div>
        ))}

        <div ref={messagesEndRef} />

      </div>

      {/* Error */}
      {error && (
        <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">
          {error}
        </div>
      )}

      {/* Controls */}
      {!connected ? (

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <button
        onClick={connectVoice}
        disabled={loading}
        className="flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 font-medium text-white transition hover:bg-violet-700 disabled:opacity-50"
      >
        {loading ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
          <Mic className="h-5 w-5" />
        )}
        Start with voice
      </button>

      <button
        onClick={connectChat}
        disabled={loading}
        className="flex items-center justify-center gap-2 rounded-xl border border-violet-200 bg-white px-4 py-3 font-medium text-violet-700 transition hover:bg-violet-50 disabled:opacity-50"
      >
        {loading ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
          <MessageSquare className="h-5 w-5" />
        )}
        Start with chat
      </button>
        </div>

      ) : (

        <div className="flex gap-3">

          {/* Separate mute button */}
          <button
            onClick={toggleMicrophone}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 font-medium text-white transition ${
              muted
                ? "bg-green-600 hover:bg-green-700"
                : "bg-gray-800 hover:bg-gray-900"
            }`}
          >

            {muted ? (
              <Mic className="h-5 w-5" />
            ) : (
              <MicOff className="h-5 w-5" />
            )}

            {muted
              ? "Unmute"
              : pendingMute
                ? "Mute now"
                : "Mute"}

          </button>

          {/* Separate end conversation button */}
          <button
            onClick={endConversation}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3 font-medium text-white transition hover:bg-red-700"
          >

            <PhoneOff className="h-5 w-5" />

            End Conversation

          </button>

        </div>

      )}

      {connected && (
        <form onSubmit={handleSendChat} className="mt-4 flex gap-2">
          <input
            type="text"
            value={chatInput}
            onChange={(event) => setChatInput(event.target.value)}
            disabled={!assistantReady || sendingChat}
            aria-label="Message the OCR assistant"
            placeholder={
              assistantReady
                ? "Type a message..."
                : assistantConnected
                  ? "Assistant starting..."
                  : "Waiting for the assistant..."
            }
            className="min-w-0 flex-1 rounded-xl border border-gray-200 px-4 py-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-violet-400 focus:ring-2 focus:ring-violet-100 disabled:bg-gray-100"
          />
          <button
            type="submit"
            disabled={
              !assistantReady ||
              sendingChat ||
              !chatInput.trim()
            }
            aria-label="Send message"
            className="flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 font-medium text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sendingChat ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Send className="h-5 w-5" />
            )}
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      )}

      <div ref={audioContainerRef} />

    </div>
  );
}
