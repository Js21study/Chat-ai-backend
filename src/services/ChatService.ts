import { prisma } from './database';
import { Role } from '@prisma/client';

export class ChatService {
  // Create or get user (for guest users, we'll use a default user)
  static async getOrCreateUser(userId?: string, email?: string, name?: string) {
    if (userId) {
      return await prisma.user.findUnique({ where: { id: userId } });
    }

    // For guest users or when no userId provided
    const defaultUser = await prisma.user.upsert({
      where: { email: 'guest@ai-chat.app' },
      update: {},
      create: {
        email: 'guest@ai-chat.app',
        name: 'Guest User'
      }
    });

    return defaultUser;
  }

  // Create new conversation
  static async createConversation(userId: string, title: string = 'New Chat') {
    return await prisma.conversation.create({
      data: {
        title,
        userId,
        messages: {
          create: {
            content: "Hello! I'm your AI assistant. How can I help you today?",
            role: Role.ASSISTANT
          }
        }
      },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' }
        }
      }
    });
  }

  // Get conversation with messages
  static async getConversation(conversationId: string) {
    return await prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' }
        },
        user: true
      }
    });
  }

  // Get all conversations for a user
  static async getUserConversations(userId: string) {
    return await prisma.conversation.findMany({
      where: { userId },
      include: {
        messages: {
          take: 1,
          orderBy: { createdAt: 'desc' }
        }
      },
      orderBy: { updatedAt: 'desc' }
    });
  }

  // Add message to conversation
  static async addMessage(conversationId: string, content: string, role: Role, metadata?: any) {
    const message = await prisma.message.create({
      data: {
        content,
        role,
        conversationId,
        metadata
      }
    });

    // Update conversation timestamp
    await prisma.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() }
    });

    return message;
  }

  // Update conversation title
  static async updateConversationTitle(conversationId: string, title: string) {
    return await prisma.conversation.update({
      where: { id: conversationId },
      data: { title }
    });
  }

  // Delete conversation
  static async deleteConversation(conversationId: string, userId: string) {
    return await prisma.conversation.deleteMany({
      where: { 
        id: conversationId,
        userId // Ensure user can only delete their own conversations
      }
    });
  }

  // Clear conversation messages (keep conversation but remove all messages except welcome)
  static async clearConversation(conversationId: string) {
    // Delete all messages except system/assistant welcome messages
    await prisma.message.deleteMany({
      where: {
        conversationId,
        role: { in: [Role.USER, Role.ASSISTANT] }
      }
    });

    // Add welcome message back
    return await prisma.message.create({
      data: {
        content: "Hello! I'm your AI assistant. How can I help you today?",
        role: Role.ASSISTANT,
        conversationId
      }
    });
  }

  // Get conversation history for AI (OpenAI format)
  static async getConversationHistory(conversationId: string) {
    const messages = await prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' }
    });

    // Convert to OpenAI format
    return messages.map(message => ({
      role: message.role.toLowerCase() as 'user' | 'assistant' | 'system',
      content: message.content
    }));
  }

  // Search conversations
  static async searchConversations(userId: string, query: string) {
    return await prisma.conversation.findMany({
      where: {
        userId,
        OR: [
          { title: { contains: query, mode: 'insensitive' } },
          { messages: { some: { content: { contains: query, mode: 'insensitive' } } } }
        ]
      },
      include: {
        messages: {
          take: 1,
          orderBy: { createdAt: 'desc' }
        }
      },
      orderBy: { updatedAt: 'desc' }
    });
  }
}