const { supabase } = require('../services/supabase');
const { Parser } = require('json2csv');

const exportController = {
  // Export personalizations as CSV
  exportCSV: async (req, res) => {
    try {
      const userId = req.user.userId;
      const { leadIds, format = 'csv' } = req.body;

      // Build query to get personalizations with lead data
      let query = supabase
        .from('personalizations')
        .select(`
          *,
          leads (
            name,
            company,
            title,
            email,
            industry,
            company_size,
            location
          )
        `)
        .eq('user_id', userId);

      // Filter by specific leads if provided
      if (leadIds && leadIds.length > 0) {
        query = query.in('lead_id', leadIds);
      }

      const { data: personalizations, error } = await query;

      if (error) {
        console.error('Error fetching personalizations for export:', error);
        return res.status(500).json({ error: 'Failed to fetch personalizations' });
      }

      if (!personalizations || personalizations.length === 0) {
        return res.status(404).json({ error: 'No personalizations found to export' });
      }

      // Transform data for export
      const exportData = personalizations.map(p => ({
        'Lead Name': p.leads?.name || 'N/A',
        'Company': p.leads?.company || 'N/A',
        'Title': p.leads?.title || 'N/A',
        'Email': p.leads?.email || 'N/A',
        'Industry': p.leads?.industry || 'N/A',
        'Company Size': p.leads?.company_size || 'N/A',
        'Location': p.leads?.location || 'N/A',
        'Email Intro 1': p.email_intros?.[0] || p.opening_lines?.[0] || 'N/A',
        'Email Intro 2': p.email_intros?.[1] || p.opening_lines?.[1] || 'N/A',
        'Email Intro 3': p.email_intros?.[2] || p.opening_lines?.[2] || 'N/A',
        'Subject Line 1': p.subject_lines?.[0] || 'N/A',
        'Subject Line 2': p.subject_lines?.[1] || 'N/A',
        'Subject Line 3': p.subject_lines?.[2] || 'N/A',
        'LinkedIn Intro 1': p.linkedin_intros?.[0] || 'N/A',
        'LinkedIn Intro 2': p.linkedin_intros?.[1] || 'N/A',
        'LinkedIn Intro 3': p.linkedin_intros?.[2] || 'N/A',
        'Confidence Score': p.confidence_score || 'N/A',
        'Status': p.status || 'N/A',
        'Generated At': p.generated_at || 'N/A'
      }));

      // Convert to CSV
      const parser = new Parser();
      const csv = parser.parse(exportData);

      // Set headers for file download
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename=personalizations_${new Date().toISOString().split('T')[0]}.csv`);

      // Log export for analytics
      await logExport(userId, 'csv', personalizations.length);

      res.send(csv);

    } catch (error) {
      console.error('Export CSV error:', error);
      res.status(500).json({ error: 'Failed to export CSV' });
    }
  },

  // Export personalizations as JSON
  exportJSON: async (req, res) => {
    try {
      const userId = req.user.userId;
      const { leadIds } = req.body;

      // Build query to get personalizations with lead data
      let query = supabase
        .from('personalizations')
        .select(`
          *,
          leads (
            name,
            company,
            title,
            email,
            industry,
            company_size,
            location
          )
        `)
        .eq('user_id', userId);

      // Filter by specific leads if provided
      if (leadIds && leadIds.length > 0) {
        query = query.in('lead_id', leadIds);
      }

      const { data: personalizations, error } = await query;

      if (error) {
        console.error('Error fetching personalizations for export:', error);
        return res.status(500).json({ error: 'Failed to fetch personalizations' });
      }

      if (!personalizations || personalizations.length === 0) {
        return res.status(404).json({ error: 'No personalizations found to export' });
      }

      // Transform data for JSON export
      const exportData = personalizations.map(p => ({
        lead: {
          name: p.leads?.name,
          company: p.leads?.company,
          title: p.leads?.title,
          email: p.leads?.email,
          industry: p.leads?.industry,
          company_size: p.leads?.company_size,
          location: p.leads?.location
        },
        personalization: {
          email_intros: p.email_intros || p.opening_lines || [],
          subject_lines: p.subject_lines || [],
          linkedin_intros: p.linkedin_intros || [],
          confidence_score: p.confidence_score,
          status: p.status,
          generated_at: p.generated_at,
          context_used: p.context_used
        }
      }));

      // Log export for analytics
      await logExport(userId, 'json', personalizations.length);

      res.json({
        export_date: new Date().toISOString(),
        total_personalizations: personalizations.length,
        data: exportData
      });

    } catch (error) {
      console.error('Export JSON error:', error);
      res.status(500).json({ error: 'Failed to export JSON' });
    }
  },

  // Get export history for user
  getExportHistory: async (req, res) => {
    try {
      const userId = req.user.userId;
      const { page = 1, limit = 50 } = req.query;

      const offset = (page - 1) * limit;

      const { data: exports, error } = await supabase
        .from('export_history')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) {
        console.error('Error fetching export history:', error);
        return res.status(500).json({ error: 'Failed to fetch export history' });
      }

      res.json({
        exports: exports || [],
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: exports?.length || 0
        }
      });

    } catch (error) {
      console.error('Get export history error:', error);
      res.status(500).json({ error: 'Failed to fetch export history' });
    }
  }
};

// Helper function to log exports
async function logExport(userId, format, count) {
  try {
    await supabase
      .from('export_history')
      .insert({
        user_id: userId,
        format: format,
        count: count,
        created_at: new Date().toISOString()
      });
  } catch (error) {
    console.error('Error logging export:', error);
    // Don't fail the export if logging fails
  }
}

module.exports = exportController;
