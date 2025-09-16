import express, { Request, Response } from 'express';
import OpenAI from 'openai';
import { Role } from '@prisma/client';
import { ChatService } from '../services/ChatService';


const router = express.Router();

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// POST /api/chat - Send message to AI with database storage
router.post('/', async (req: Request, res: Response): Promise<void> => {
  try {
    const { message, conversationId, userId } = req.body;

    if (!message) {
      res.status(400).json({ 
        error: 'Message is required',
        success: false 
      });
      return;
    }

    // Get or create user (for now, using guest user if no userId provided)
    const user = await ChatService.getOrCreateUser(userId);
    if (!user) {
      res.status(400).json({
        error: 'Failed to get or create user',
        success: false
      });
      return;
    }

    let conversation;

    // Get existing conversation or create new one
    if (conversationId) {
      conversation = await ChatService.getConversation(conversationId);
      if (!conversation) {
        res.status(404).json({
          error: 'Conversation not found',
          success: false
        });
        return;
      }
    } else {
      // Create new conversation
      conversation = await ChatService.createConversation(user.id);
    }

    // Add user message to database
    await ChatService.addMessage(conversation.id, message, Role.USER);

    // Get conversation history for AI
    const conversationHistory = await ChatService.getConversationHistory(conversation.id);

    // Add system message if it's not already there
    const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: 'You are a helpful AI assistant. Be concise and helpful.' },
      ...conversationHistory.slice(1) // Skip the welcome message for AI context
    ];

    // Call OpenAI API
    const completion = await openai.chat.completions.create({
      model: 'gpt-3.5-turbo',
      messages,
      max_tokens: 1000,
      temperature: 0.7,
    });

    const aiResponse = completion.choices[0].message.content;

    if (!aiResponse) {
      res.status(500).json({ 
        error: 'No response from AI',
        success: false 
      });
      return;
    }

    // Save AI response to database
    await ChatService.addMessage(
      conversation.id, 
      aiResponse, 
      Role.ASSISTANT,
      { usage: completion.usage }
    );

    // Auto-generate title for new conversations based on first user message
    if (conversation.title === 'New Chat' && conversation.messages.length <= 2) {
      const autoTitle = message.length > 50 
        ? `${message.substring(0, 47)}...` 
        : message;
      await ChatService.updateConversationTitle(conversation.id, autoTitle);
    }

    // Return response in format expected by frontend
    res.json({
      success: true,
      response: aiResponse,
      conversationId: conversation.id,
      usage: completion.usage
    });

  } catch (error) {
    console.error('Chat API Error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    res.status(500).json({
      success: false,
      error: 'Failed to get AI response',
      message: errorMessage
    });
  }
});

// GET /api/chat/conversations - Get all conversations for user
router.get('/conversations', async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId } = req.query;

    // Get or create user
    const user = await ChatService.getOrCreateUser(userId as string);
    if (!user) {
      res.status(400).json({
        error: 'Failed to get user',
        success: false
      });
      return;
    }

    const conversations = await ChatService.getUserConversations(user.id);

    // Format for frontend
    const formattedConversations = conversations.map(conv => ({
      id: conv.id,
      title: conv.title,
      createdAt: conv.createdAt,
      updatedAt: conv.updatedAt,
      lastMessage: conv.messages[0]?.content || "Hello! I'm your AI assistant. How can I help you today?"
    }));

    res.json({
      success: true,
      conversations: formattedConversations
    });

  } catch (error) {
    console.error('Get Conversations Error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to get conversations',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// GET /api/chat/conversations/:id - Get specific conversation with messages
router.get('/conversations/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const conversation = await ChatService.getConversation(id);
    
    if (!conversation) {
      res.status(404).json({
        success: false,
        error: 'Conversation not found'
      });
      return;
    }

    // Format messages for frontend (matching your Zustand store format)
    const messages = conversation.messages.map((msg, index) => ({
      id: index + 1,
      text: msg.content,
      sender: msg.role === Role.USER ? 'user' : 'ai',
      timestamp: msg.createdAt
    }));

    res.json({
      success: true,
      conversation: {
        id: conversation.id,
        title: conversation.title,
        messages,
        createdAt: conversation.createdAt
      }
    });

  } catch (error) {
    console.error('Get Conversation Error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to get conversation',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// PUT /api/chat/conversations/:id - Update conversation title
router.put('/conversations/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { title } = req.body;

    if (!title) {
      res.status(400).json({
        success: false,
        error: 'Title is required'
      });
      return;
    }

    const conversation = await ChatService.updateConversationTitle(id, title);

    res.json({
      success: true,
      conversation: {
        id: conversation.id,
        title: conversation.title,
        updatedAt: conversation.updatedAt
      }
    });

  } catch (error) {
    console.error('Update Conversation Error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update conversation',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// DELETE /api/chat/conversations/:id - Delete conversation
router.delete('/conversations/:id', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { userId } = req.body;

    // Get or create user
    const user = await ChatService.getOrCreateUser(userId);
    if (!user) {
      res.status(400).json({
        error: 'Failed to get user',
        success: false
      });
      return;
    }

    const result = await ChatService.deleteConversation(id, user.id);

    if (result.count === 0) {
      res.status(404).json({
        success: false,
        error: 'Conversation not found or access denied'
      });
      return;
    }

    res.json({
      success: true,
      message: 'Conversation deleted successfully'
    });

  } catch (error) {
    console.error('Delete Conversation Error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to delete conversation',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

// POST /api/chat/conversations/:id/clear - Clear conversation messages
router.post('/conversations/:id/clear', async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    
    await ChatService.clearConversation(id);

    res.json({
      success: true,
      message: 'Conversation cleared successfully'
    });

  } catch (error) {
    console.error('Clear Conversation Error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to clear conversation',
      message: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

export default router;