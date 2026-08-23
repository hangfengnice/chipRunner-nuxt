interface ChatMessage {
  role: string
  content: string
}

interface Session {
  id: string //
  createTime: string // 毫秒
  updateTime: string
  version: string // 1.0.0
  messages: ChatMessage[]
}
