import React, { useState, useEffect, useRef, useMemo } from 'react';
import './App.css';

const TreeNode = ({ node, onAdd, onDelete, onSelect, selectedChatId }) => {
  const [expanded, setExpanded] = useState(true);

  if (node.type === 'chat') {
    return (
      <div 
        className={`tree-chat ${selectedChatId === node.id ? 'active' : ''}`}
      >
        <span onClick={() => onSelect(node.id, node.name)} style={{ flex: 1 }}>💬 {node.name}</span>
        {node.id !== 'chat_main' && (
          <button 
            className="delete-btn" 
            title="刪除對話"
            onClick={(e) => {
              e.stopPropagation();
              if (window.confirm(`確定要刪除對話「${node.name}」嗎？`)) {
                onDelete(node.id);
              }
            }}
          >🗑️</button>
        )}
      </div>
    );
  }

  // 排序：資料夾在上，對話在下
  const sortedChildren = node.children ? [...node.children].sort((a, b) => {
    if (a.type === b.type) return 0;
    return a.type === 'folder' ? -1 : 1;
  }) : [];

  return (
    <div className="tree-folder">
      <div className="tree-folder-header">
        <span onClick={() => setExpanded(!expanded)} className="folder-name">
          {expanded ? '📂' : '📁'} {node.name}
        </span>
        <div className="folder-actions">
          <button onClick={() => {
            const name = prompt('輸入新資料夾名稱：');
            if (name) onAdd(node.id, 'folder', name);
          }} title="新增資料夾">+📁</button>
          <button onClick={() => {
            const name = prompt('輸入新對話名稱：');
            if (name) onAdd(node.id, 'chat', name);
          }} title="新增對話">+💬</button>
          {node.id !== 'root' && (
            <button className="delete-btn" onClick={(e) => {
              e.stopPropagation();
              if (window.confirm(`確定要刪除資料夾「${node.name}」及其內容嗎？`)) {
                onDelete(node.id);
              }
            }} title="刪除資料夾">🗑️</button>
          )}
        </div>
      </div>
      {expanded && sortedChildren.length > 0 && (
        <div className="tree-children">
          {sortedChildren.map(child => (
            <TreeNode key={child.id} node={child} onAdd={onAdd} onDelete={onDelete} onSelect={onSelect} selectedChatId={selectedChatId} />
          ))}
        </div>
      )}
    </div>
  );
};

function App() {
  const [nickname, setNickname] = useState('');
  const [isJoined, setIsJoined] = useState(false);
  const [messages, setMessages] = useState([]);
  const [users, setUsers] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const ws = useRef(null);
  const messagesEndRef = useRef(null);

  // 樹狀目錄狀態 (將被後端覆寫)
  const [treeData, setTreeData] = useState({
    id: 'root',
    name: '連線中...',
    type: 'folder',
    children: []
  });
  const [selectedChatId, setSelectedChatId] = useState('chat_main');
  const [selectedChatName, setSelectedChatName] = useState('預設大廳');

  const handleJoin = (e) => {
    e.preventDefault();
    if (!nickname.trim()) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.hostname}:8000/ws/${nickname}`;
    ws.current = new WebSocket(wsUrl);

    ws.current.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'message') {
        setMessages((prev) => [...prev, { sender: data.sender, text: data.message, chatId: data.chatId }]);
      } else if (data.type === 'users') {
        setUsers(data.users);
      } else if (data.type === 'tree') {
        setTreeData(data.treeData);
      }
    };

    ws.current.onclose = () => {
      setIsJoined(false);
      setMessages([]);
      setUsers([]);
    };

    setIsJoined(true);
  };

  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!inputValue.trim() || !ws.current) return;
    
    // 傳送 JSON 格式，包含所在的頻道 ID
    ws.current.send(JSON.stringify({ 
      type: 'message', 
      text: inputValue, 
      chatId: selectedChatId 
    }));
    setInputValue('');
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, selectedChatId]);

  useEffect(() => {
    return () => {
      if (ws.current) ws.current.close();
    };
  }, []);

  // 透過 WebSocket 同步新增節點
  const addNode = (parentId, type, name) => {
    if (ws.current && ws.current.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify({
        type: 'add_node',
        parentId,
        nodeType: type,
        name
      }));
    }
  };

  // 透過 WebSocket 刪除節點
  const deleteNode = (nodeId) => {
    if (ws.current && ws.current.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify({
        type: 'delete_node',
        nodeId
      }));
      if (selectedChatId === nodeId) {
        setSelectedChatId('chat_main');
        setSelectedChatName('預設大廳');
      }
    }
  };

  const handleSelectChat = (id, name) => {
    setSelectedChatId(id);
    setSelectedChatName(name);
  };

  // 過濾出當前頻道的訊息
  const currentMessages = useMemo(() => {
    return messages.filter(msg => msg.chatId === selectedChatId);
  }, [messages, selectedChatId]);

  if (!isJoined) {
    return (
      <div className="join-container">
        <form onSubmit={handleJoin} className="join-form">
          <h2>加入聊天室</h2>
          <input
            type="text"
            placeholder="請輸入您的暱稱"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            autoFocus
          />
          <button type="submit">進入</button>
        </form>
      </div>
    );
  }

  return (
    <div className="chat-container">
      <div className="sidebar">
        <div className="sidebar-top">
          <h3>線上用戶 ({users.length})</h3>
          <ul className="user-list">
            {users.map((user, index) => (
              <li key={index} className={user === nickname ? 'me' : ''}>
                {user} {user === nickname && '(你)'}
              </li>
            ))}
          </ul>
        </div>
        <div className="sidebar-bottom">
          <h3>對話目錄</h3>
          <div className="tree-container">
            <TreeNode 
              node={treeData} 
              onAdd={addNode} 
              onDelete={deleteNode}
              onSelect={handleSelectChat} 
              selectedChatId={selectedChatId} 
            />
          </div>
        </div>
      </div>
      <div className="main-chat">
        <div className="chat-header">
          <h2>{selectedChatName}</h2>
        </div>
        <div className="messages-area">
          {currentMessages.map((msg, index) => {
            const isMe = msg.sender === nickname;
            const isSys = msg.sender === 'System';
            const isFirstInGroup = index === 0 || currentMessages[index - 1].sender !== msg.sender;
            const showSender = !isMe && !isSys && isFirstInGroup;
            
            return (
              <div key={index} className={`message ${isMe ? 'my-message' : isSys ? 'sys-message' : ''} ${isFirstInGroup && !isSys ? 'first-in-group' : ''}`}>
                {showSender && <span className="sender">{msg.sender}</span>}
                <span className="text">{msg.text}</span>
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>
        <form onSubmit={handleSendMessage} className="input-area">
          <input
            type="text"
            placeholder={`在 ${selectedChatName} 輸入訊息...`}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            autoFocus
          />
          <button type="submit">發送</button>
        </form>
      </div>
    </div>
  );
}

export default App;
