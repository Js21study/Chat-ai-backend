export interface ChatMessage {
    role: 'user' | 'assistant' | 'system';
    content: string;
    timestamp?: string;
  }

  export interface ChatRequest {
    message: string;
    conversationId?: string;
  }
  
  export interface ChatResponse {
    success: boolean;
    response: string;
    conversationId?: string;
    usage?: {
      prompt_tokens: number;
      completion_tokens: number;
      total_tokens: number;
    };
  }
  
  export interface ErrorResponse {
    success: boolean;
    error: string;
    message?: string;
  }
  
  export interface HealthResponse {
    status: string;
    timestamp: string;
    environment?: string;
    version?: string;
  }
  
  export interface StreamChunk {
    content?: string;
    error?: string;
  }
  
  // Frontend types (matches your @types)
  export interface Message {
    id: number;
    text: string;
    sender: 'user' | 'ai';
    timestamp: Date;
  }
  
  export interface Conversation {
    id: string;
    messages: Message[];
    createdAt: Date;
    title: string;
  }