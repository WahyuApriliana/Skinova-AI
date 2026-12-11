import { useState, useRef, useEffect } from "react";
import ThemeToggle from "./components/ThemeToggle";
import "./App.css";

const MIcon = ({ name, size = 18, className = "" }) => (
  <span
    className={`material-symbols-outlined ${className}`}
    style={{ fontSize: `${size}px` }}
  >
    {name}
  </span>
);

const navigation = [
  { id: "chat", label: "New Chat", icon: "chat_bubble_outline" },
  { id: "skin", label: "Skin Detection", icon: "biotech" },
];

const defaultSessions = [
  { id: "preset-1", title: "Cara merawat kulit berminyak", messages: [] },
  { id: "preset-2", title: "Penyebab jerawat di wajah", messages: [] },
  { id: "preset-3", title: "Rutinitas skincare harian", messages: [] },
];

function App() {
  // Tambahkan ref ini di dekat fileInputRef / messageEndRef
  const brandMarkRef = useRef(null);
  const [eyeOffset, setEyeOffset] = useState({ x: 0, y: 0 });

  // Efek mata maskot mengikuti arah kursor di layar
  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!brandMarkRef.current) return;
      const rect = brandMarkRef.current.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;

      const deltaX = e.clientX - centerX;
      const deltaY = e.clientY - centerY;
      const angle = Math.atan2(deltaY, deltaX);

      // Jarak maksimal pergerakan mata di dalam bola (dalam pixel)
      const maxMove = 5.5;
      const distance = Math.min(Math.hypot(deltaX, deltaY) / 35, maxMove);

      setEyeOffset({
        x: Math.cos(angle) * distance,
        y: Math.sin(angle) * distance,
      });
    };

    window.addEventListener("mousemove", handleMouseMove);
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, []);

  const [activePage, setActivePage] = useState("chat");
  const [mode, setMode] = useState("standard");
  const [message, setMessage] = useState("");

  // Muat daftar sesi percakapan dari localStorage
  const [sessions, setSessions] = useState(() => {
    try {
      const saved = localStorage.getItem("skinova-sessions");
      return saved ? JSON.parse(saved) : defaultSessions;
    } catch {
      return defaultSessions;
    }
  });

  // Muat ID chat yang terakhir aktif sebelum halaman di-refresh
  const [activeSessionId, setActiveSessionId] = useState(() => {
    return localStorage.getItem("skinova-active-session") || null;
  });

  const [mobileSidebar, setMobileSidebar] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [isTyping, setIsTyping] = useState(false);
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);
  const messageEndRef = useRef(null);

  // Cari sesi yang sedang terbuka saat ini
  const currentSession = sessions.find((s) => s.id === activeSessionId) || null;
  const messages = currentSession ? currentSession.messages : [];

  // Simpan otomatis ke localStorage setiap kali sesi atau pesan berubah
  useEffect(() => {
    try {
      localStorage.setItem("skinova-sessions", JSON.stringify(sessions));
    } catch (err) {
      console.error("Gagal menyimpan riwayat chat:", err);
    }
  }, [sessions]);

  // Simpan ID sesi aktif agar tetap terbuka setelah refresh
  useEffect(() => {
    if (activeSessionId) {
      localStorage.setItem("skinova-active-session", activeSessionId);
    } else {
      localStorage.removeItem("skinova-active-session");
    }
  }, [activeSessionId]);

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTyping]);

  const startNewChat = () => {
    setActivePage("chat");
    setActiveSessionId(null);
    setMessage("");
    setSelectedFile(null);
    setMobileSidebar(false);
  };

  const openPage = (page) => {
    setActivePage(page);
    setMobileSidebar(false);
  };

  const clearAllHistory = () => {
    setSessions([]);
    setActiveSessionId(null);
    localStorage.removeItem("skinova-sessions");
    localStorage.removeItem("skinova-active-session");
  };

  const sendMessage = async (event) => {
    event?.preventDefault();

    if (!message.trim()) return;

    if (mode !== "standard") {
      alert("Mode RAG belum tersedia. Untuk sementara, gunakan Standard.");
      return;
    }

    const currentMessage = message.trim();
    const userMessage = {
      id: Date.now(),
      role: "user",
      content: currentMessage,
      file: selectedFile?.name || null,
    };

    let targetSessionId = activeSessionId;

    // Jika ini pesan pertama di New Chat, buat sesi baru dan simpan ke daftar Recent Chats
    if (!targetSessionId) {
      targetSessionId = `chat-${Date.now()}`;
      const newSession = {
        id: targetSessionId,
        title: currentMessage.slice(0, 35),
        messages: [userMessage],
      };
      setSessions((prev) => [newSession, ...prev]);
      setActiveSessionId(targetSessionId);
    } else {
      // Tambahkan pesan user ke sesi yang sedang aktif
      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetSessionId
            ? { ...s, messages: [...s.messages, userMessage] }
            : s
        )
      );
    }

    setMessage("");
    setSelectedFile(null);
    setIsTyping(true);

    try {
      const response = await fetch("http://localhost:8000/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: currentMessage,
          mode: "standard",
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          typeof result.detail === "string"
            ? result.detail
            : JSON.stringify(result.detail || "Terjadi kesalahan pada backend.")
        );
      }

      const assistantMessage = {
        id: Date.now() + 1,
        role: "assistant",
        content: result.answer,
      };

      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetSessionId
            ? { ...s, messages: [...s.messages, assistantMessage] }
            : s
        )
      );
    } catch (error) {
      const errorMessage = {
        id: Date.now() + 1,
        role: "assistant",
        content: `Gagal menghubungi AI: ${error.message}. Pastikan backend FastAPI dan Bionic sedang berjalan.`,
      };

      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetSessionId
            ? { ...s, messages: [...s.messages, errorMessage] }
            : s
        )
      );
    } finally {
      setIsTyping(false);
    }
  };

  const handleFile = (event) => {
    const file = event.target.files?.[0];
    if (file) setSelectedFile(file);
    event.target.value = "";
  };

  const handleTextareaKey = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  };

  const renderTopbar = () => (
    <header className="chat-topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="mobile-menu-button"
          onClick={() => setMobileSidebar(true)}
          aria-label="Open menu"
        >
          <MIcon name="menu" size={20} />
        </button>

        {sidebarCollapsed && (
          <button
            type="button"
            className="desktop-expand-button"
            onClick={() => setSidebarCollapsed(false)}
            aria-label="Expand sidebar"
            title="Buka sidebar"
          >
            <MIcon name="dock_to_right" size={18} />
          </button>
        )}

        <div className="product-badge">
          <span className="product-dot" />
          <span className="product-title">Skinova AI</span>
        </div>

        <div className="model-pill">
          <span>Qwen2.5-VL-7B</span>
          <MIcon name="expand_more" size={16} />
        </div>
      </div>

      <div className="topbar-right">
        <ThemeToggle />
      </div>
    </header>
  );

  const renderComposer = () => (
    <form className="composer" onSubmit={sendMessage}>
      {selectedFile && (
        <div className="file-preview">
          <MIcon name="image" size={15} />
          <span>{selectedFile.name}</span>
          <button type="button" onClick={() => setSelectedFile(null)}>
            ×
          </button>
        </div>
      )}

      <textarea
        ref={textareaRef}
        rows={2}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        onKeyDown={handleTextareaKey}
        placeholder="Message Skinova..."
      />

      <div className="composer-toolbar">
        <div className="composer-actions">
          <button
            type="button"
            className="composer-tool"
            onClick={() => fileInputRef.current?.click()}
            title="Attach image"
          >
            <MIcon name="attach_file" size={16} />
            <span>Attach</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.pdf,.doc,.docx,.txt"
            hidden
            onChange={handleFile}
          />

          <div className="mode-selector">
            <button
              type="button"
              className={mode === "standard" ? "mode-option active" : "mode-option"}
              onClick={() => setMode("standard")}
            >
              Standard
            </button>
            <button
              type="button"
              className={mode === "rag" ? "mode-option active" : "mode-option"}
              onClick={() => setMode("rag")}
            >
              RAG
            </button>
          </div>
        </div>

        <button
          className="send-button"
          type="submit"
          disabled={!message.trim() && !selectedFile}
          aria-label="Send message"
        >
          <MIcon name="send" size={18} />
        </button>
      </div>
    </form>
  );

  const renderChat = () => (
    <div className="chat-page">
      {renderTopbar()}

      <div className="chat-content">
        {messages.length === 0 ? (
          <div className="welcome-section">
            {/* Floating 3D Glassmorphism Orb Mascot */}
            <div className="orb-wrapper">
              <div className="orb-glow" />
              <div className="orb-sphere">
                <div className="orb-core" />
                <div className="orb-highlight" />
              </div>
            </div>

            <p className="welcome-eyebrow">YOUR AI SKIN HEALTH ASSISTANT</p>
            <h1>
              Good to see <span className="accent-text">you.</span>
            </h1>
            <p className="welcome-description">
              Ask anything about skin health, skincare routines, or upload an
              image to explore your skin concerns.
            </p>

            {/* Prompt Box tepat di bawah hero seperti di referensi */}
            <div className="welcome-composer-wrap">{renderComposer()}</div>

            {/* 2x2 Feature Cards Grid */}
            <div className="suggestion-grid">
              <button
                type="button"
                className="suggestion-card"
                onClick={() =>
                  setMessage("Bagaimana cara merawat kulit berminyak?")
                }
              >
                <div className="suggestion-card-left">
                  <div className="suggestion-icon-circle">
                    <MIcon name="spa" size={20} />
                  </div>
                  <div className="suggestion-text">
                    <span className="suggestion-title">Skin care routine</span>
                    <span className="suggestion-description">
                      Find a routine that suits your skin type.
                    </span>
                  </div>
                </div>
                <MIcon
                  name="arrow_forward"
                  size={18}
                  className="suggestion-arrow"
                />
              </button>

              <button
                type="button"
                className="suggestion-card"
                onClick={() =>
                  setMessage("Apa penyebab jerawat dan bagaimana mengatasinya?")
                }
              >
                <div className="suggestion-card-left">
                  <div className="suggestion-icon-circle alt">
                    <MIcon name="water_drop" size={20} />
                  </div>
                  <div className="suggestion-text">
                    <span className="suggestion-title">Understand acne</span>
                    <span className="suggestion-description">
                      Learn about acne causes and care.
                    </span>
                  </div>
                </div>
                <MIcon
                  name="arrow_forward"
                  size={18}
                  className="suggestion-arrow"
                />
              </button>

              <button
                type="button"
                className="suggestion-card"
                onClick={() =>
                  setMessage("Apa perbedaan kulit kering dan dehidrasi?")
                }
              >
                <div className="suggestion-card-left">
                  <div className="suggestion-icon-circle">
                    <MIcon name="menu_book" size={20} />
                  </div>
                  <div className="suggestion-text">
                    <span className="suggestion-title">Skin knowledge</span>
                    <span className="suggestion-description">
                      Explore skin conditions and knowledge.
                    </span>
                  </div>
                </div>
                <MIcon
                  name="arrow_forward"
                  size={18}
                  className="suggestion-arrow"
                />
              </button>

              <button
                type="button"
                className="suggestion-card"
                onClick={() => openPage("skin")}
              >
                <div className="suggestion-card-left">
                  <div className="suggestion-icon-circle alt">
                    <MIcon name="biotech" size={20} />
                  </div>
                  <div className="suggestion-text">
                    <span className="suggestion-title">Skin detection</span>
                    <span className="suggestion-description">
                      Explore image-based skin analysis.
                    </span>
                  </div>
                </div>
                <MIcon
                  name="arrow_forward"
                  size={18}
                  className="suggestion-arrow"
                />
              </button>
            </div>

            <p className="composer-disclaimer welcome-disclaimer">
              Skinova AI can make mistakes. This tool does not replace
              professional medical advice.
            </p>
          </div>
        ) : (
          <div className="conversation">
            {messages.map((item) => (
              <div className={`message-row ${item.role}`} key={item.id}>
                <div className={`message-avatar ${item.role}`}>
                  {item.role === "assistant" ? "S" : "Y"}
                </div>
                <div className="message-body">
                  <div className="message-author">
                    {item.role === "assistant" ? "Skinova" : "You"}
                  </div>
                  {item.file && (
                    <div className="attached-file">
                      <MIcon name="image" size={15} />
                      {item.file}
                    </div>
                  )}
                  <p>{item.content}</p>
                </div>
              </div>
            ))}
            {isTyping && (
              <div className="message-row assistant">
                <div className="message-avatar assistant">S</div>
                <div className="message-body">
                  <div className="message-author">Skinova</div>
                  <div className="typing-indicator">
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
              </div>
            )}
            <div ref={messageEndRef} />
          </div>
        )}
      </div>

      {/* Composer menempel di bawah hanya saat percakapan sudah berjalan */}
      {messages.length > 0 && (
        <div className="composer-area">
          {renderComposer()}
          <p className="composer-disclaimer">
            Skinova AI can make mistakes. This tool does not replace
            professional medical advice.
          </p>
        </div>
      )}
    </div>
  );

  const renderSkinDetection = () => (
    <div className="subpage-wrapper">
      {renderTopbar()}
      <div className="feature-page">
        <div className="feature-heading">
          <span className="feature-eyebrow">IMAGE ANALYSIS</span>
          <h1>Skin Detection</h1>
          <p>Explore visible skin concerns with AI-powered image analysis.</p>
        </div>
        <div className="feature-panel">
          <div
            className="upload-zone"
            onClick={() => fileInputRef.current?.click()}
          >
            <div className="upload-icon">
              <MIcon name="image" size={26} />
            </div>
            <h3>Upload a skin image</h3>
            <p>Choose an image from your device to get started.</p>
            <span className="upload-button">Choose image</span>
            <small>PNG, JPG or JPEG</small>
            <input
              type="file"
              accept="image/*"
              hidden
              ref={fileInputRef}
              onChange={handleFile}
            />
          </div>
          {selectedFile && (
            <div className="selected-upload">
              <MIcon name="image" size={17} />
              <span>{selectedFile.name}</span>
              <button type="button" onClick={() => setSelectedFile(null)}>
                Remove
              </button>
            </div>
          )}
          <div className="disclaimer-panel">
            <strong>Important note</strong>
            <p>
              Skinova provides informational analysis only. Results are not a
              medical diagnosis. Consult a qualified dermatologist for medical
              concerns.
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="app-shell ambient-canvas">
      {mobileSidebar && (
        <button
          type="button"
          className="sidebar-backdrop"
          onClick={() => setMobileSidebar(false)}
          aria-label="Close sidebar"
        />
      )}

      <aside
        className={`sidebar ${mobileSidebar ? "sidebar-open" : ""} ${
          sidebarCollapsed ? "sidebar-collapsed" : ""
        }`}
      >
        <div className="sidebar-top">
          <div className="sidebar-brand">
            <div className="brand-left">
              <div
                ref={brandMarkRef}
                className="brand-mark"
                aria-label="Skinova Mascot Logo"
                style={{
                  transform: `translate(${eyeOffset.x * 0.35}px, ${eyeOffset.y * 0.35}px)`,
                }}
              >
                <span
                  className="brand-orb-eyes"
                  style={{
                    transform: `translate(${eyeOffset.x}px, ${eyeOffset.y}px)`,
                  }}
                >
                  <span className="brand-orb-eye" />
                  <span className="brand-orb-eye" />
                </span>
              </div>
              <div className="brand-text">
                <span className="brand-name">skinova</span>
                <span className="brand-caption">AI SKIN HEALTH</span>
              </div>
            </div>

            <button
              type="button"
              className="collapse-button desktop-only"
              onClick={() => setSidebarCollapsed(true)}
              aria-label="Collapse sidebar"
              title="Tutup sidebar"
            >
              <MIcon name="dock_to_right" size={19} />
            </button>

            <button
              type="button"
              className="icon-button sidebar-close mobile-only"
              onClick={() => setMobileSidebar(false)}
              aria-label="Close menu"
            >
              ×
            </button>
          </div>

          <button
            type="button"
            className="new-chat-button"
            onClick={startNewChat}
          >
            <MIcon name="add" size={18} />
            <span>New chat</span>
          </button>

          <div className="sidebar-section">
            <span className="sidebar-section-label">WORKSPACE</span>
            <nav className="sidebar-nav">
              {navigation.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={`nav-item ${activePage === item.id ? "active" : ""}`}
                  onClick={() =>
                    item.id === "chat" ? startNewChat() : openPage(item.id)
                  }
                >
                  <MIcon name={item.icon} size={19} />
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
          </div>

          <div className="sidebar-section history-section">
            <div className="history-heading">
              <span className="sidebar-section-label">RECENT CHATS</span>
              <button
                type="button"
                className="subtle-icon-button"
                title="Clear history"
                onClick={clearAllHistory}
              >
                <MIcon name="delete_outline" size={16} />
              </button>
            </div>
            <div className="history-list">
              {sessions.length ? (
                sessions.map((session) => (
                  <button
                    type="button"
                    className={`history-item ${
                      activeSessionId === session.id ? "selected" : ""
                    }`}
                    key={session.id}
                    onClick={() => {
                      setActivePage("chat");
                      setActiveSessionId(session.id);
                      setMobileSidebar(false);
                    }}
                  >
                    <MIcon name="chat_bubble_outline" size={16} />
                    <span>{session.title}</span>
                  </button>
                ))
              ) : (
                <p className="empty-history">No recent conversations</p>
              )}
            </div>
          </div>
        </div>

        <div className="sidebar-bottom">
          <div className="sidebar-model-card">
            <div className="model-card-top">
              <span className="status-dot" />
              <span>MODEL STATUS</span>
            </div>
            <strong>Qwen2.5-VL-7B</strong>
            <span className="model-card-caption">Bionic · Local inference</span>
          </div>

          <button
            type="button"
            className="profile-button"
            onClick={() => openPage("settings")}
          >
            <div className="profile-left">
              <div className="profile-avatar">W</div>
              <div className="profile-info">
                <strong>Workspace</strong>
                <span>Personal environment</span>
              </div>
            </div>
            <MIcon name="settings" size={18} className="profile-settings-icon" />
          </button>
        </div>
      </aside>

      <main className="main-area">
        {activePage === "chat" && renderChat()}
        {activePage === "skin" && renderSkinDetection()}
        {activePage === "settings" && (
          <div className="subpage-wrapper">
            {renderTopbar()}
            <div className="feature-page">
              <div className="feature-heading">
                <span className="feature-eyebrow">PREFERENCES</span>
                <h1>Settings</h1>
                <p>Application settings will be available here.</p>
              </div>
              <div className="feature-panel">
                <div className="settings-row">
                  <div>
                    <strong>Appearance</strong>
                    <p>Switch between Light and Dark mode.</p>
                  </div>
                  <ThemeToggle />
                </div>
                <div className="settings-row">
                  <div>
                    <strong>Language</strong>
                    <p>Interface language</p>
                  </div>
                  <span className="settings-value">English / Indonesia</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;