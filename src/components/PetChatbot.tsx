import { FormEvent, useEffect, useRef, useState } from "react";
import { CHATBOT_SUGGESTIONS } from "../data/jellyvale";

interface ChatCommand {
  name: string;
  desc: string;
}

interface ChatMessage {
  id: number;
  role: "user" | "bot";
  text: string;
  commands?: ChatCommand[];
}

function answerQuestion(q: string): { reply: string; commands?: ChatCommand[] } {
  const lower = q.toLowerCase();
  if (lower.includes("số dư") || lower.includes("bal") || lower.includes("tiền") || lower.includes("coin")) {
    return {
      reply: "Bạn dùng lệnh ExcellentEconomy trong game để kiểm tra số dư Coin hiện tại:",
      commands: [
        { name: "bal", desc: "Xem số dư Coin của bạn" },
        { name: "pay <tên> <số tiền>", desc: "Chuyển Coin cho người chơi khác" },
      ],
    };
  }
  if (lower.includes("nhà") || lower.includes("home")) {
    return {
      reply: "Đặt và dịch chuyển về điểm nhà bằng các lệnh sau:",
      commands: [
        { name: "sethome [tên]", desc: "Lưu vị trí hiện tại làm nhà" },
        { name: "home [tên]", desc: "Dịch chuyển về nhà" },
      ],
    };
  }
  if (lower.includes("tpa") || lower.includes("mời")) {
    return {
      reply: "Dùng lệnh dịch chuyển tới người chơi khác:",
      commands: [
        { name: "tpa <tên>", desc: "Gửi yêu cầu dịch chuyển tới người chơi" },
        { name: "tpaccept", desc: "Chấp nhận lời mời dịch chuyển" },
      ],
    };
  }
  if (lower.includes("skin")) {
    return {
      reply: "Đổi skin trực tiếp trên server Minecraft bằng SkinsRestorer:",
      commands: [{ name: "skin <tên_skin>", desc: "Đổi skin theo tên nhân vật" }],
    };
  }
  if (lower.includes("online")) {
    return {
      reply: "Xem danh sách người chơi đang có mặt trên server:",
      commands: [{ name: "list", desc: "Liệt kê người chơi đang online" }],
    };
  }
  if (lower.includes("claim") || lower.includes("vùng đất")) {
    return {
      reply: "Bảo vệ vùng đất của bạn khỏi bị phá hoại:",
      commands: [
        { name: "claim", desc: "Tạo vùng bảo vệ quanh vị trí đứng" },
        { name: "trust <tên>", desc: "Cho phép bạn bè xây dựng trong claim" },
      ],
    };
  }
  if (lower.includes("nexo") || lower.includes("rút")) {
    return {
      reply: "Vật phẩm trúng thưởng có thể rút thẳng vào server bằng lệnh:",
      commands: [{ name: "nexo give <player> <item_id>", desc: "Nhận vật phẩm Nexo vào túi đồ" }],
    };
  }
  return {
    reply:
      "Mình là Pet của JellyVale! Bạn có thể hỏi về số dư (/bal), về nhà (/home), dịch chuyển (/tpa), đổi skin (/skin), claim đất (/claim) hoặc rút đồ (nexo give).",
  };
}

export function PetChatbot() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 1,
      role: "bot",
      text: "Chào bạn! Hỏi Pet về các lệnh Minecraft dùng trên server JellyVale nhé.",
    },
  ]);
  const logRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const sendQuestion = (question: string) => {
    const clean = question.trim();
    if (!clean) return;
    const ans = answerQuestion(clean);
    setMessages((prev) => [
      ...prev,
      { id: Date.now(), role: "user", text: clean },
      { id: Date.now() + 1, role: "bot", text: ans.reply, commands: ans.commands },
    ]);
    setInput("");
    setTimeout(() => {
      if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
    }, 30);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendQuestion(input);
  };

  const handleCopy = async (name: string) => {
    const text = "/" + name;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCmd(name);
      setTimeout(() => setCopiedCmd(null), 1600);
    } catch {
      /* ignore */
    }
  };

  return (
    <>
      <button
        type="button"
        className="chat-fab"
        aria-haspopup="dialog"
        aria-controls="chatbot"
        aria-label="Mở Pet"
        onClick={() => setOpen((v) => !v)}
      >
        <svg viewBox="0 0 12 12" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
          <path
            fill="currentColor"
            d="M2 0h8v1H2z M1 1h10v7H1z M2 8h8v1H2z M5 9h2v2H5z"
          />
          <path
            fill="#1a1b22"
            d="M3 3h1v1H3z M5 3h1v1H5z M7 3h1v1H7z M3 5h1v1H3z M5 5h1v1H5z M7 5h1v1H7z"
          />
        </svg>
      </button>

      <dialog
        ref={dialogRef}
        id="chatbot"
        className="chatbot"
        aria-labelledby="chatbot-title"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === dialogRef.current) setOpen(false);
        }}
      >
        <header className="chatbot-head">
          <span className="chatbot-avatar" aria-hidden="true">
            <svg viewBox="0 0 8 8" role="presentation" focusable="false" shapeRendering="crispEdges">
              <path fill="#3b4a63" d="M1 0h6v1H1z M0 1h8v5H0z M1 6h6v2H1z" />
              <path fill="#6b7f9e" d="M1 1h6v1H1z M1 5h6v1H1z" />
              <path fill="#8fe8b0" d="M1 2h2v2H1z M5 2h2v2H5z" />
              <path fill="#1d2a3d" d="M2 2h1v1H2z M5 2h1v1H5z" />
              <path fill="#f7c948" d="M3 4h2v1H3z" />
            </svg>
          </span>
          <div className="chatbot-title-wrap">
            <h2 id="chatbot-title">Pet</h2>
            <p className="chatbot-sub">Hỏi Pet về lệnh Minecraft bạn có thể dùng trong server</p>
          </div>
          <button
            type="button"
            className="chatbot-close"
            id="chatbot-close"
            aria-label="Đóng Pet"
            onClick={() => setOpen(false)}
          >
            <svg viewBox="0 0 12 12" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
              <path
                fill="currentColor"
                d="M2 2h1v1H2z M3 3h1v1H3z M4 4h1v1H4z M5 5h1v1H5z M6 6h1v1H6z M7 7h1v1H7z M8 8h1v1H8z M9 7h1v1H9z M8 6h1v1H8z M7 5h1v1H7z M6 4h1v1H6z M5 3h1v1H5z M4 2h1v1H4z M3 1h1v1H3z M2 0h1v1H2z M1 1h1v1H1z M7 5h1v1H7z M8 4h1v1H8z M9 3h1v1H9z M10 2h1v1h-1z M11 1h1v1h-1z"
              />
            </svg>
          </button>
        </header>

        <div
          className="chatbot-log"
          id="chatbot-log"
          ref={logRef}
          role="log"
          aria-live="polite"
          aria-label="Cuộc trò chuyện với Pet"
        >
          {messages.map((m) => (
            <div key={m.id}>
              <div className={m.role === "user" ? "chat-msg user" : "chat-msg bot"}>
                {m.text}
              </div>
              {m.commands && m.commands.length > 0 && (
                <div className="chat-cmds">
                  {m.commands.map((cmd) => (
                    <button
                      key={cmd.name}
                      type="button"
                      className="chat-cmd"
                      title="Bấm để chép lệnh"
                      onClick={() => handleCopy(cmd.name)}
                    >
                      <code>/{cmd.name}</code>
                      <span>{cmd.desc}</span>
                      <span className="copy-hint">
                        {copiedCmd === cmd.name ? "đã chép" : "chép"}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="chatbot-chips" id="chatbot-chips" aria-label="Câu hỏi gợi ý">
          {CHATBOT_SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              className="chat-chip"
              onClick={() => sendQuestion(s)}
            >
              {s}
            </button>
          ))}
        </div>

        <form className="chatbot-form" id="chatbot-form" onSubmit={handleSubmit}>
          <label className="visually-hidden" htmlFor="chatbot-input">
            Câu hỏi của bạn
          </label>
          <input
            id="chatbot-input"
            className="chatbot-input"
            type="text"
            name="q"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ví dụ: lệnh xem số dư là gì?"
            autoComplete="off"
            maxLength={500}
          />
          <button type="submit" className="chatbot-send" id="chatbot-send">
            Gửi
          </button>
        </form>
      </dialog>
    </>
  );
}

