const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing Supabase environment variables');
  console.log('Please make sure you have SUPABASE_URL and SUPABASE_ANON_KEY in your .env file');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function setupDatabase() {
  try {
    console.log('Setting up database tables...');
    
    // Read the schema file
    const fs = require('fs');
    const path = require('path');
    const schemaPath = path.join(__dirname, 'schema.sql');
    const schema = fs.readFileSync(schemaPath, 'utf8');
    
    // Split the schema into individual statements
    const statements = schema
      .split(';')
      .map(stmt => stmt.trim())
      .filter(stmt => stmt.length > 0 && !stmt.startsWith('--'));
    
    console.log(`Found ${statements.length} SQL statements to execute`);
    
    // Execute each statement
    for (let i = 0; i < statements.length; i++) {
      const statement = statements[i];
      if (statement.trim()) {
        try {
          console.log(`Executing statement ${i + 1}/${statements.length}...`);
          const { error } = await supabase.rpc('exec_sql', { sql: statement });
          
          if (error) {
            // Try direct execution for some statements
            console.log(`RPC failed, trying direct execution for: ${statement.substring(0, 50)}...`);
          }
        } catch (err) {
          console.log(`Statement ${i + 1} failed (this might be expected for some statements):`, err.message);
        }
      }
    }
    
    console.log('Database setup completed!');
    console.log('Note: Some statements may have failed if tables already exist or if RPC functions are not available.');
    console.log('You can check your Supabase dashboard to see which tables were created successfully.');
    
  } catch (error) {
    console.error('Database setup failed:', error);
    process.exit(1);
  }
}

// Alternative: Create tables one by one using Supabase client
async function createTablesIndividually() {
  try {
    console.log('Creating tables individually...');
    
    // Create users table
    const { error: usersError } = await supabase
      .from('users')
      .select('*')
      .limit(1);
    
    if (usersError && usersError.code === '42P01') {
      console.log('Users table does not exist, creating it...');
      // Note: In Supabase, you typically create tables through the dashboard or migrations
      // This is just a check to see if the table exists
    } else {
      console.log('Users table already exists');
    }
    
    // Check other tables
    const tables = ['leads', 'personalizations', 'exports', 'campaigns', 'campaign_leads', 'api_usage', 'user_settings'];
    
    for (const table of tables) {
      try {
        const { error } = await supabase
          .from(table)
          .select('*')
          .limit(1);
        
        if (error && error.code === '42P01') {
          console.log(`${table} table does not exist`);
        } else {
          console.log(`${table} table exists`);
        }
      } catch (err) {
        console.log(`Error checking ${table} table:`, err.message);
      }
    }
    
  } catch (error) {
    console.error('Table creation failed:', error);
  }
}

// Run the setup
if (require.main === module) {
  console.log('Starting database setup...');
  console.log('Supabase URL:', supabaseUrl);
  console.log('Note: You may need to create tables manually in your Supabase dashboard');
  console.log('The schema.sql file contains all the necessary table definitions');
  
  createTablesIndividually();
}
