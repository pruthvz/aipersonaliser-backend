const OpenAI = require('openai');
const { supabase } = require('../services/supabase');

// Debug: Check if environment variable is loaded
console.log('🔑 OpenAI API Key loaded:', process.env.OPENAI_API_KEY ? 'YES' : 'NO');
if (process.env.OPENAI_API_KEY) {
  console.log('🔑 API Key starts with:', process.env.OPENAI_API_KEY.substring(0, 7) + '...');
} else {
  console.log('❌ OPENAI_API_KEY not found in environment variables');
}

// Initialize OpenAI client
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const personalizationController = {
  // Generate personalization for a single lead
  generatePersonalization: async (req, res) => {
    try {
      const userId = req.user.userId;
      const { leadId, linkedinUrl, websiteUrl, additionalContext } = req.body;

      // Get lead data
      const { data: lead, error: leadError } = await supabase
        .from('leads')
        .select('*')
        .eq('id', leadId)
        .eq('user_id', userId)
        .single();

      if (leadError || !lead) {
        return res.status(404).json({ error: 'Lead not found' });
      }

      // Check if personalization already exists
      const { data: existingPersonalization } = await supabase
        .from('personalizations')
        .select('*')
        .eq('lead_id', leadId)
        .eq('user_id', userId)
        .single();

      if (existingPersonalization) {
        return res.status(400).json({ 
          error: 'Personalization already exists for this lead',
          personalization: existingPersonalization
        });
      }

      // Prepare context for GPT
      const context = {
        name: lead.name,
        company: lead.company,
        title: lead.title,
        industry: lead.industry,
        companySize: lead.company_size,
        location: lead.location,
        linkedinUrl: linkedinUrl || lead.linkedin_url,
        websiteUrl: websiteUrl || lead.website,
        additionalContext: additionalContext || ''
      };

      // Generate personalized content using GPT
      const personalizationResult = await generateGPTContent(context);

      // Calculate confidence score based on content quality
      const confidenceScore = calculateConfidenceScore(personalizationResult);

      // Create the insert object
      const insertData = {
        user_id: userId,
        lead_id: leadId,
        opening_lines: personalizationResult.emailIntros || [],
        subject_lines: personalizationResult.subjectLines || [],
        follow_up_lines: personalizationResult.linkedinIntros || [],
        confidence_score: confidenceScore,
        company_info: context,
        generated_at: new Date().toISOString()
      };

      // Store personalization in database
      const { data: personalization, error: insertError } = await supabase
        .from('personalizations')
        .insert(insertData)
        .select('*')
        .single();

      if (insertError) {
        console.error('Database insert error:', insertError);
        return res.status(500).json({ 
          error: 'Failed to save personalization to database',
          details: insertError.message 
        });
      }

      // Update lead status to personalized
      await supabase
        .from('leads')
        .update({ status: 'personalized' })
        .eq('id', leadId)
        .eq('user_id', userId);

      res.status(201).json({
        message: 'Personalization generated successfully',
        personalization: {
          id: personalization.id,
          emailIntros: personalization.opening_lines,
          subjectLines: personalization.subject_lines,
          linkedinIntros: personalization.follow_up_lines,
          confidenceScore: personalization.confidence_score,
          status: 'completed'
        }
      });

    } catch (error) {
      console.error('Generate personalization error:', error);
      res.status(500).json({ error: 'Failed to generate personalization' });
    }
  },

  // Get personalization for a specific lead
  getPersonalization: async (req, res) => {
    try {
      const userId = req.user.userId;
      const leadId = req.params.leadId;

      const { data: personalization, error } = await supabase
        .from('personalizations')
        .select('*')
        .eq('lead_id', leadId)
        .eq('user_id', userId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          return res.status(404).json({ error: 'Personalization not found' });
        }
        console.error('Error fetching personalization:', error);
        return res.status(500).json({ error: 'Failed to fetch personalization' });
      }

      res.json({ personalization });

    } catch (error) {
      console.error('Get personalization error:', error);
      res.status(500).json({ error: 'Failed to fetch personalization' });
    }
  },

  // Update personalization
  updatePersonalization: async (req, res) => {
    try {
      const userId = req.user.userId;
      const personalizationId = req.params.personalizationId;
      const updateData = req.body;

      // Remove fields that shouldn't be updated
      delete updateData.id;
      delete updateData.user_id;
      delete updateData.lead_id;
      delete updateData.created_at;

      const { data: personalization, error } = await supabase
        .from('personalizations')
        .update({
          ...updateData,
          updated_at: new Date().toISOString()
        })
        .eq('id', personalizationId)
        .eq('user_id', userId)
        .select('*')
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          return res.status(404).json({ error: 'Personalization not found' });
        }
        console.error('Error updating personalization:', error);
        return res.status(500).json({ error: 'Failed to update personalization' });
      }

      res.json({ message: 'Personalization updated successfully', personalization });

    } catch (error) {
      console.error('Update personalization error:', error);
      res.status(500).json({ error: 'Failed to update personalization' });
    }
  },

  // Get all personalizations for the user
  getUserPersonalizations: async (req, res) => {
    try {
      const userId = req.user.userId;
      const { page = 1, limit = 50 } = req.query;

      let query = supabase
        .from('personalizations')
        .select(`
          *,
          leads (
            name,
            company,
            title,
            email
          )
        `)
        .eq('user_id', userId)
        .order('generated_at', { ascending: false });

      // Apply pagination
      const offset = (page - 1) * limit;
      query = query.range(offset, offset + limit - 1);

      const { data: personalizations, error } = await query;

      if (error) {
        console.error('Error fetching personalizations:', error);
        return res.status(500).json({ error: 'Failed to fetch personalizations' });
      }

      // Get total count for pagination
      const { count: totalCount } = await supabase
        .from('personalizations')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId);

      // Ensure all array fields are never null
      const sanitizedPersonalizations = (personalizations || []).map(p => ({
        ...p,
        opening_lines: p.opening_lines || [],
        subject_lines: p.subject_lines || [],
        follow_up_lines: p.follow_up_lines || []
      }));

      res.json({
        personalizations: sanitizedPersonalizations,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: totalCount || 0,
          pages: Math.ceil((totalCount || 0) / limit)
        }
      });

    } catch (error) {
      console.error('Get user personalizations error:', error);
      res.status(500).json({ error: 'Failed to fetch personalizations' });
    }
  },

  // Get personalization statistics
  getPersonalizationStats: async (req, res) => {
    try {
      const userId = req.user.userId;

      // Get all personalizations for the user
      const { data: personalizations, error: personalizationError } = await supabase
        .from('personalizations')
        .select('confidence_score, status, generated_at')
        .eq('user_id', userId);

      if (personalizationError) {
        console.error('Error fetching personalizations:', personalizationError);
        return res.status(500).json({ error: 'Failed to fetch personalization statistics' });
      }

      const totalPersonalizations = personalizations?.length || 0;
      
      // Calculate confidence score breakdown
      const highConfidenceCount = personalizations?.filter(p => p.confidence_score >= 8).length || 0;
      const mediumConfidenceCount = personalizations?.filter(p => p.confidence_score >= 5 && p.confidence_score < 8).length || 0;
      const lowConfidenceCount = personalizations?.filter(p => p.confidence_score < 5).length || 0;
      
      // Calculate average confidence score
      let avgConfidenceScore = 0;
      if (totalPersonalizations > 0) {
        const totalConfidence = personalizations?.reduce((sum, p) => sum + (p.confidence_score || 0), 0) || 0;
        avgConfidenceScore = Math.round((totalConfidence / totalPersonalizations) * 10) / 10;
      }

      // Calculate success rate (based on completed status)
      const completedCount = personalizations?.filter(p => p.status === 'completed').length || 0;
      const successRate = totalPersonalizations > 0 ? Math.round((completedCount / totalPersonalizations) * 100) : 0;

      const stats = {
        totalPersonalizations,
        avgConfidenceScore,
        highConfidenceCount,
        mediumConfidenceCount,
        lowConfidenceCount,
        successRate
      };

      res.json({ stats });

    } catch (error) {
      console.error('Get personalization stats error:', error);
      res.status(500).json({ error: 'Failed to fetch personalization statistics' });
    }
  },

  // Delete personalization
  deletePersonalization: async (req, res) => {
    try {
      const userId = req.user.userId;
      const personalizationId = req.params.personalizationId;

      // First, get the personalization to check if it exists and get the lead_id
      const { data: personalization, error: fetchError } = await supabase
        .from('personalizations')
        .select('lead_id')
        .eq('id', personalizationId)
        .eq('user_id', userId)
        .single();

      if (fetchError) {
        if (fetchError.code === 'PGRST116') {
          return res.status(404).json({ error: 'Personalization not found' });
        }
        console.error('Error fetching personalization:', fetchError);
        return res.status(500).json({ error: 'Failed to fetch personalization' });
      }

      // Delete the personalization
      const { error: deleteError } = await supabase
        .from('personalizations')
        .delete()
        .eq('id', personalizationId)
        .eq('user_id', userId);

      if (deleteError) {
        console.error('Error deleting personalization:', deleteError);
        return res.status(500).json({ error: 'Failed to delete personalization' });
      }

      // Update the lead status back to 'new' since personalization was deleted
      if (personalization.lead_id) {
        await supabase
          .from('leads')
          .update({ status: 'new' })
          .eq('id', personalization.lead_id)
          .eq('user_id', userId);
      }

      res.json({ message: 'Personalization deleted successfully' });

    } catch (error) {
      console.error('Delete personalization error:', error);
      res.status(500).json({ error: 'Failed to delete personalization' });
    }
  }
};

// Generate GPT content
async function generateGPTContent(context) {
  try {
    const prompt = `Generate personalized outreach content for ${context.name}, who is a ${context.title} at ${context.company} in the ${context.industry} industry.

Company Size: ${context.companySize}
Location: ${context.location}
Additional Context: ${context.additionalContext}

Please provide:

EMAIL INTROS:
1. [First email intro]
2. [Second email intro]
3. [Third email intro]

SUBJECT LINES:
1. [First subject line]
2. [Second subject line]
3. [Third subject line]

LINKEDIN INTROS:
1. [First LinkedIn intro]
2. [Second LinkedIn intro]
3. [Third LinkedIn intro]

Make each option genuinely different and personalized. Use specific details about their company, role, or industry. Avoid generic templates.`;

    const completion = await openai.chat.completions.create({
      model: 'gpt-4',
      messages: [
        {
          role: 'system',
          content: 'You are an expert sales outreach specialist who creates highly personalized, engaging content for B2B outreach campaigns.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      max_tokens: 1000,
      temperature: 0.7
    });

    const content = completion.choices[0]?.message?.content || '';
    return parseGPTResponse(content);

  } catch (error) {
    console.error('GPT API error:', error);
    // Return fallback content
    return {
      emailIntros: [
        `Hi ${context.name}, I noticed your work at ${context.company} and was impressed by your approach to ${context.industry}.`,
        `Hello ${context.name}, I came across ${context.company} and thought your role as ${context.title} might be interested in what we're working on.`,
        `Hi there ${context.name}, I've been following ${context.company}'s work in ${context.industry} and wanted to connect.`
      ],
      subjectLines: [
        `Quick question about ${context.company}`,
        `${context.industry} insights for ${context.company}`,
        `Connecting about ${context.company}`
      ],
      linkedinIntros: [
        `Hi ${context.name}, I noticed your work at ${context.company} and wanted to connect.`,
        `Hello ${context.name}, I'm impressed by ${context.company}'s work in ${context.industry}.`,
        `Hi there ${context.name}, I'd love to learn more about your work at ${context.company}.`
      ]
    };
  }
}

// Parse GPT response into structured format
function parseGPTResponse(content) {
  try {
    const lines = content.split('\n').filter(line => line.trim());
    
    const emailIntros = [];
    const subjectLines = [];
    const linkedinIntros = [];
    
    let currentSection = '';
    
    for (const line of lines) {
      if (line.includes('EMAIL INTROS:')) {
        currentSection = 'email';
      } else if (line.includes('SUBJECT LINES:')) {
        currentSection = 'subject';
      } else if (line.includes('LINKEDIN INTROS:')) {
        currentSection = 'linkedin';
      } else if (line.match(/^\d+\./)) {
        const content = line.replace(/^\d+\.\s*/, '').trim();
        
        if (currentSection === 'email' && content) {
          emailIntros.push(content);
        } else if (currentSection === 'subject' && content) {
          subjectLines.push(content);
        } else if (currentSection === 'linkedin' && content) {
          linkedinIntros.push(content);
        }
      }
    }

    return {
      emailIntros: emailIntros.slice(0, 3),
      subjectLines: subjectLines.slice(0, 3),
      linkedinIntros: linkedinIntros.slice(0, 3)
    };
  } catch (error) {
    console.error('Error parsing GPT response:', error);
    // Fallback to simple parsing
    return {
      emailIntros: ['Personalized email intro based on company and role'],
      subjectLines: ['Relevant subject line for your business'],
      linkedinIntros: ['Personalized LinkedIn connection message']
    };
  }
}

// Calculate confidence score based on content quality
function calculateConfidenceScore(content) {
  let score = 0;
  
  // Check if we have all required content types
  if (content.emailIntros && content.emailIntros.length >= 3) score += 2.0;
  if (content.subjectLines && content.subjectLines.length >= 3) score += 2.0;
  if (content.linkedinIntros && content.linkedinIntros.length >= 3) score += 2.0;
  
  // Check content quality (length, specificity)
  const hasSpecificContent = content.emailIntros?.some(intro => 
    intro.length > 50 && (intro.includes('company') || intro.includes('role'))
  );
  if (hasSpecificContent) score += 2.0;
  
  // Check for personalization indicators
  const hasPersonalization = content.emailIntros?.some(intro =>
    intro.includes('your') || intro.includes('recent') || intro.includes('specific')
  );
  if (hasPersonalization) score += 1.0;
  
  // Ensure score is between 0-9.99 to match numeric(3,2) constraint
  return Math.min(Math.max(score, 0), 9.99);
}

module.exports = personalizationController;
