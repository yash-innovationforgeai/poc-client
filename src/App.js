import React, { useEffect, useState, useRef } from "react";
import { io } from "socket.io-client";
import "./index.css";

const SOCKET_URL = process.env.REACT_APP_SOCKET_URL || "http://localhost:4000";

const statusToClass = (s) => {
  if (!s || s === "-") return "status-cell";
  if (s === "Complete") return "status-cell s-green";
  if (s === "Processing") return "status-cell s-blue";
  if (s === "HIL Required") return "status-cell s-yellow";
  if (s === "Re-injected") return "status-cell s-red";
  return "status-cell";
};

function ContractRow({ c }) {
  const agents = ["A1", "A2", "A3", "A4"];
  return (
    <tr>
      <td style={{ textAlign: "left", paddingLeft: "16px" }}>{c.id}</td>
      {agents.map(a => (
        <td key={a}>
          <span className={statusToClass(c.agents[a])}>
            {c.agents[a] === "-" ? "" : c.agents[a]}
          </span>
        </td>
      ))}
    </tr>
  );
}

export default function App() {
  const [contracts, setContracts] = useState([]);
  const [logs, setLogs] = useState([]);
  const [jobId, setJobId] = useState(null);
  const socketRef = useRef(null);

  useEffect(() => {
    // connect socket
    const socket = io(SOCKET_URL, { transports: ["websocket"], autoConnect: true });
    socketRef.current = socket;

    socket.on("connect", () => {
      console.log("connected to orchestrator", socket.id);
    });

    socket.on("status", (payload) => {
      setJobId(payload.jobId);
      setContracts(payload.contracts || []);
    });

    socket.on("log", (entry) => {
      setLogs(prev => [entry, ...prev].slice(0, 200));
    });

    // fallback polling in case socket fails after 2s
    const poller = setTimeout(() => {
      if (!socket.connected) {
        console.warn("Socket not connected, starting polling fallback");
        const interval = setInterval(async () => {
          try {
            const r = await fetch(`${process.env.REACT_APP_API_URL || "http://localhost:4000"}/status`);
            const j = await r.json();
            setJobId(j.jobId);
            setContracts(j.contracts || []);
            setLogs(j.eventLog || []);
          } catch (e) {}
        }, 4000);
        socketRef.current._pollInterval = interval;
      }
    }, 2000);

    return () => {
      clearTimeout(poller);
      if (socketRef.current) {
        if (socketRef.current._pollInterval) clearInterval(socketRef.current._pollInterval);
        socketRef.current.disconnect();
      }
    };
  }, []);

  const triggerJob = async () => {
    // trigger via socket + HTTP as fallback
    const socket = socketRef.current;
    if (socket && socket.connected) {
      socket.emit("trigger", { count: 10 });
    } else {
      await fetch(`${process.env.REACT_APP_API_URL || "http://localhost:4000"}/trigger`, { method: "POST", headers:{ "Content-Type":"application/json"}, body: JSON.stringify({ count: 10 }) });
    }
    setLogs([]);
  };

  return (
    <div className="container">
      <div className="header">
        <div>
          <h2 style={{ margin: 0 }}>GenEntContractsX — Orchestration POC</h2>
          <div style={{ color: "#9aa8b9", fontSize: 13, marginTop: 4 }}>{jobId ? `Job: ${jobId}` : "No job running"}</div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="button small" onClick={() => triggerJob()}>Trigger Job</button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 12 }}>
        <table className="table">
          <thead>
            <tr>
              <th style={{ textAlign: "left", paddingLeft: "16px" }}>Contract ID</th>
              <th>A1: Extract</th>
              <th>A2: Curation</th>
              <th>A3: Rights Avails</th>
              <th>A4: Royalties</th>
            </tr>
          </thead>
          <tbody>
            {contracts.map(c => <ContractRow key={c.id} c={c} />)}
          </tbody>
        </table>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 360px", gap: 12 }}>
        <div className="card">
          <h4 style={{ marginTop: 0 }}>Event Log (most recent)</h4>
          <div className="event-list">
            {logs.length === 0 && <div style={{ color: "#9aa8b9" }}>No events yet</div>}
            {logs.map((l, idx) => (
              <div key={idx} style={{ padding: 8, borderBottom: "1px solid rgba(255,255,255,0.03)" }}>
                <div style={{ fontSize: 12, color: "#9aa8b9" }}>{l.ts} — <strong>{l.contractId}</strong></div>
                <div style={{ marginTop: 6 }}>{l.message}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <h4 style={{ marginTop: 0 }}>Legend</h4>
          <div style={{ display: "grid", gap: 8 }}>
            <div><span className="status-cell s-green">Complete</span> — Completed successfully</div>
            <div><span className="status-cell s-blue">Processing</span> — In progress</div>
            <div><span className="status-cell s-yellow">HIL Required</span> — Human review needed</div>
            <div><span className="status-cell s-red">Re-injected</span> — Sent back for correction</div>
          </div>
          <div style={{ height: 8 }} />
          <h4 style={{ marginTop: 8 }}>Controls</h4>
          <button className="button small" onClick={() => triggerJob()}>Restart / Trigger new job</button>
        </div>
      </div>
    </div>
  );
}
