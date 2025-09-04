const csv = require('csv-parser');
const fs = require('fs');
const { supabase } = require('../services/supabase');

const leadController = {
  // Upload and process CSV file
  async uploadCSV(req, res) {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No CSV file uploaded' });
      }

      const userId = req.user.userId;
      const filePath = req.file.path;
      const leads = [];

      // Parse CSV file
      await new Promise((resolve, reject) => {
        let rowCount = 0;
        let firstRow = null;
        
        fs.createReadStream(filePath)
          .pipe(csv())
          .on('data', (row) => {
            rowCount++;
            
            // Log first row for debugging
            if (rowCount === 1) {
              firstRow = row;
              console.log('CSV Headers found:', Object.keys(row));
            }
            
            // Normalize column names and extract data (handle both uppercase and lowercase)
            const lead = {
              name: row.Name || row.name || row['First Name'] || row['first name'] || row['first_name'] || '',
              company: row.Company || row.company || '',
              title: row.Title || row.title || row['Job Title'] || row['job title'] || row['job_title'] || '',
              email: row.Email || row.email || '',
              linkedin_url: row['LinkedIn URL'] || row['linkedin_url'] || row['linkedin url'] || row.linkedin || '',
              website: row.Website || row.website || row.website_url || row['website url'] || '',
              phone: row.Phone || row.phone || row.phone_number || row['phone number'] || '',
              industry: row.Industry || row.industry || '',
              company_size: row['Company Size'] || row.company_size || row['company size'] || '',
              location: row.Location || row.location || row.city || row.state || '',
              notes: row.Notes || row.notes || row.description || '',
              tags: row.Tags || row.tags ? (row.Tags || row.tags).split(',').map(tag => tag.trim()) : []
            };

            // Only add leads with at least name and company
            if (lead.name && lead.company) {
              leads.push(lead);
            } else {
              console.log(`Skipping row ${rowCount}: name="${lead.name}", company="${lead.company}"`);
            }
          })
          .on('end', () => {
            console.log(`CSV parsing complete. Total rows: ${rowCount}, Valid leads: ${leads.length}`);
            resolve();
          })
          .on('error', reject);
      });

      if (leads.length === 0) {
        return res.status(400).json({ error: 'No valid leads found in CSV. Please ensure you have at least Name and Company columns.' });
      }

      // Insert leads into database
      const leadsWithUserId = leads.map(lead => ({
        ...lead,
        user_id: userId,
        status: 'new',
        created_at: new Date().toISOString()
      }));

      const { data: insertedLeads, error: insertError } = await supabase
        .from('leads')
        .insert(leadsWithUserId)
        .select('*');

      if (insertError) {
        console.error('Error inserting leads:', insertError);
        return res.status(500).json({ error: 'Failed to save leads to database' });
      }

      // Clean up uploaded file
      fs.unlinkSync(filePath);

      res.status(201).json({
        message: `Successfully processed ${leads.length} leads`,
        leads: insertedLeads,
        totalProcessed: leads.length
      });

    } catch (error) {
      console.error('CSV upload error:', error);
      res.status(500).json({ error: 'Failed to process CSV file' });
    }
  },

  // Get all leads for a user
  async getLeads(req, res) {
    try {
      const userId = req.user.userId;
      const { page = 1, limit = 50, status, search } = req.query;

      let query = supabase
        .from('leads')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      // Apply filters
      if (status && status !== 'all') {
        query = query.eq('status', status);
      }

      if (search) {
        query = query.or(`name.ilike.%${search}%,company.ilike.%${search}%,email.ilike.%${search}%`);
      }

      // Apply pagination
      const offset = (page - 1) * limit;
      query = query.range(offset, offset + limit - 1);

      const { data: leads, error, count } = await query;

      if (error) {
        console.error('Error fetching leads:', error);
        return res.status(500).json({ error: 'Failed to fetch leads' });
      }

      // Get total count for pagination
      const { count: totalCount } = await supabase
        .from('leads')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId);

      res.json({
        leads: leads || [],
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: totalCount || 0,
          pages: Math.ceil((totalCount || 0) / limit)
        }
      });

    } catch (error) {
      console.error('Get leads error:', error);
      res.status(500).json({ error: 'Failed to fetch leads' });
    }
  },

  // Get a single lead
  async getLead(req, res) {
    try {
      const userId = req.user.userId;
      const leadId = req.params.id;

      const { data: lead, error } = await supabase
        .from('leads')
        .select('*')
        .eq('id', leadId)
        .eq('user_id', userId)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          return res.status(404).json({ error: 'Lead not found' });
        }
        console.error('Error fetching lead:', error);
        return res.status(500).json({ error: 'Failed to fetch lead' });
      }

      res.json({ lead });

    } catch (error) {
      console.error('Get lead error:', error);
      res.status(500).json({ error: 'Failed to fetch lead' });
    }
  },

  // Update a lead
  async updateLead(req, res) {
    try {
      const userId = req.user.userId;
      const leadId = req.params.id;
      const updateData = req.body;

      // Remove fields that shouldn't be updated
      delete updateData.id;
      delete updateData.user_id;
      delete updateData.created_at;

      const { data: lead, error } = await supabase
        .from('leads')
        .update({
          ...updateData,
          updated_at: new Date().toISOString()
        })
        .eq('id', leadId)
        .eq('user_id', userId)
        .select('*')
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          return res.status(404).json({ error: 'Lead not found' });
        }
        console.error('Error updating lead:', error);
        return res.status(500).json({ error: 'Failed to update lead' });
      }

      res.json({ message: 'Lead updated successfully', lead });

    } catch (error) {
      console.error('Update lead error:', error);
      res.status(500).json({ error: 'Failed to update lead' });
    }
  },

  // Delete a lead
  async deleteLead(req, res) {
    try {
      const userId = req.user.userId;
      const leadId = req.params.id;

      const { error } = await supabase
        .from('leads')
        .delete()
        .eq('id', leadId)
        .eq('user_id', userId);

      if (error) {
        console.error('Error deleting lead:', error);
        return res.status(500).json({ error: 'Failed to delete lead' });
      }

      res.json({ message: 'Lead deleted successfully' });

    } catch (error) {
      console.error('Delete lead error:', error);
      res.status(500).json({ error: 'Failed to delete lead' });
    }
  },

  // Delete multiple leads
  async deleteMultipleLeads(req, res) {
    try {
      const userId = req.user.userId;
      const { leadIds } = req.body;

      if (!leadIds || !Array.isArray(leadIds) || leadIds.length === 0) {
        return res.status(400).json({ error: 'Please provide an array of lead IDs to delete' });
      }

      const { error } = await supabase
        .from('leads')
        .delete()
        .in('id', leadIds)
        .eq('user_id', userId);

      if (error) {
        console.error('Error deleting leads:', error);
        return res.status(500).json({ error: 'Failed to delete leads' });
      }

      res.json({ message: `Successfully deleted ${leadIds.length} leads` });

    } catch (error) {
      console.error('Delete multiple leads error:', error);
      res.status(500).json({ error: 'Failed to delete leads' });
    }
  },



  // Get lead statistics
  async getLeadStats(req, res) {
    try {
      const userId = req.user.userId;

      // Get total leads count
      const { count: totalLeads } = await supabase
        .from('leads')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId);

      // Get leads by status
      const { data: statusCounts, error: statusError } = await supabase
        .from('leads')
        .select('status')
        .eq('user_id', userId);

      if (statusError) {
        console.error('Error fetching status counts:', statusError);
        return res.status(500).json({ error: 'Failed to fetch lead statistics' });
      }

      // Get personalization data for confidence calculation
      const { data: personalizations, error: personalizationError } = await supabase
        .from('personalizations')
        .select('confidence_score')
        .eq('user_id', userId)
        .not('confidence_score', 'is', null);

      if (personalizationError) {
        console.error('Error fetching personalizations:', personalizationError);
      }

      // Calculate status counts with correct status mapping
      const personalizedLeads = statusCounts?.filter(l => l.status === 'personalized').length || 0;
      const completedLeads = statusCounts?.filter(l => l.status === 'completed').length || 0;
      const newLeads = statusCounts?.filter(l => l.status === 'new').length || 0;
      const processingLeads = statusCounts?.filter(l => l.status === 'processing').length || 0;

      // Calculate average confidence score
      let avgConfidence = 0;
      if (personalizations && personalizations.length > 0) {
        const totalConfidence = personalizations.reduce((sum, p) => sum + (p.confidence_score || 0), 0);
        avgConfidence = Math.round((totalConfidence / personalizations.length) * 10) / 10;
      }

      const stats = {
        totalLeads: totalLeads || 0,
        personalizedLeads: personalizedLeads,
        processedLeads: personalizedLeads + completedLeads, // Include both personalized and completed
        pendingLeads: newLeads + processingLeads,
        responseRate: 0, // Will be calculated when we add response tracking
        avgConfidence: avgConfidence
      };

      res.json({ stats });

    } catch (error) {
      console.error('Get lead stats error:', error);
      res.status(500).json({ error: 'Failed to fetch lead statistics' });
    }
  }
};

module.exports = leadController;
