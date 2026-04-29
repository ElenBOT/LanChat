import json
import uuid
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

app = FastAPI()

@app.get("/")
async def root():
    return {"message": "歡迎來到聊天室後端 API！請前往 http://localhost:3000 訪問前端網頁。"}

class ConnectionManager:
    def __init__(self):
        self.active_connections = {}
        # 初始的樹狀結構 (作為後端唯一真實狀態)
        self.tree_data = {
            "id": "root",
            "name": "我的群組",
            "type": "folder",
            "children": [
                { "id": "chat_main", "name": "預設大廳", "type": "chat" }
            ]
        }

    async def connect(self, websocket, nickname):
        await websocket.accept()
        self.active_connections[websocket] = nickname
        await self.broadcast_user_list()
        
        # 當新用戶連線時，將當前的資料夾結構發送給他
        await websocket.send_text(json.dumps({
            "type": "tree",
            "treeData": self.tree_data
        }))
        
        await self.broadcast_message("System", f"{nickname} 加入了聊天室", "chat_main")

    def disconnect(self, websocket):
        if websocket in self.active_connections:
            nickname = self.active_connections[websocket]
            del self.active_connections[websocket]
            return nickname
        return None

    async def broadcast_message(self, sender, message, chat_id="chat_main"):
        data = json.dumps({
            "type": "message", 
            "sender": sender, 
            "message": message, 
            "chatId": chat_id
        })
        for connection in list(self.active_connections.keys()):
            try:
                await connection.send_text(data)
            except Exception:
                pass

    async def broadcast_user_list(self):
        users = list(self.active_connections.values())
        data = json.dumps({"type": "users", "users": users})
        for connection in list(self.active_connections.keys()):
            try:
                await connection.send_text(data)
            except Exception:
                pass

    async def broadcast_tree(self):
        data = json.dumps({"type": "tree", "treeData": self.tree_data})
        for connection in list(self.active_connections.keys()):
            try:
                await connection.send_text(data)
            except Exception:
                pass

    def add_node_to_tree(self, parent_id, node_type, name):
        new_node = {
            "id": "node_" + str(uuid.uuid4())[:8],
            "name": name,
            "type": node_type
        }
        if node_type == "folder":
            new_node["children"] = []

        def insert_node(node):
            if node["id"] == parent_id and node.get("type") == "folder":
                node.setdefault("children", []).append(new_node)
                return True
            for child in node.get("children", []):
                if insert_node(child):
                    return True
            return False

        insert_node(self.tree_data)

    def delete_node_from_tree(self, node_id):
        if node_id == "root":
            return

        def remove_node(parent_node):
            if "children" in parent_node:
                for i, child in enumerate(parent_node["children"]):
                    if child["id"] == node_id:
                        del parent_node["children"][i]
                        return True
                    if remove_node(child):
                        return True
            return False

        remove_node(self.tree_data)

manager = ConnectionManager()

@app.websocket("/ws/{nickname}")
async def websocket_endpoint(websocket: WebSocket, nickname: str):
    await manager.connect(websocket, nickname)
    try:
        while True:
            data_str = await websocket.receive_text()
            try:
                # 嘗試解析為 JSON 格式 (新版前端)
                payload = json.loads(data_str)
                msg_type = payload.get("type")
                
                if msg_type == "message":
                    chat_id = payload.get("chatId", "chat_main")
                    text = payload.get("text", "")
                    await manager.broadcast_message(nickname, text, chat_id)
                    
                elif msg_type == "add_node":
                    parent_id = payload.get("parentId")
                    node_type = payload.get("nodeType")
                    name = payload.get("name")
                    if parent_id and node_type and name:
                        manager.add_node_to_tree(parent_id, node_type, name)
                        await manager.broadcast_tree()
                        
                elif msg_type == "delete_node":
                    node_id = payload.get("nodeId")
                    if node_id:
                        manager.delete_node_from_tree(node_id)
                        await manager.broadcast_tree()
                        
            except json.JSONDecodeError:
                # 兼容舊版純文字訊息，預設發送到 chat_main
                await manager.broadcast_message(nickname, data_str, "chat_main")
                
    except WebSocketDisconnect:
        disconnected_user = manager.disconnect(websocket)
        if disconnected_user:
            await manager.broadcast_user_list()
            await manager.broadcast_message("System", f"{disconnected_user} 離開了聊天室", "chat_main")
