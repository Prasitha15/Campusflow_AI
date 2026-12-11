-- CampusFlow AI schema (MySQL 8+ / MariaDB 10.5+). Run via: npm run db:init
CREATE TABLE IF NOT EXISTS departments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(10) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  role ENUM('student','staff','admin') NOT NULL,
  department_id INT NULL,
  roll_no VARCHAR(30) NULL,
  program VARCHAR(100) NULL,
  year_of_study TINYINT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (department_id) REFERENCES departments(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS request_types (
  id INT AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(50) NOT NULL UNIQUE,
  label VARCHAR(100) NOT NULL,
  description VARCHAR(300) NOT NULL,
  department_id INT NOT NULL,
  required_fields JSON NOT NULL,
  required_documents JSON NOT NULL,
  FOREIGN KEY (department_id) REFERENCES departments(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  ref_no VARCHAR(30) NULL UNIQUE,
  student_id INT NOT NULL,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  category VARCHAR(50) NULL,
  urgency ENUM('low','normal','high') NOT NULL DEFAULT 'normal',
  ai_summary VARCHAR(500) NULL,
  ai_confidence DECIMAL(4,3) NULL,
  extracted_fields JSON NULL,
  status ENUM('submitted','processing','needs_clarification','pending_approval','approved','rejected','completed','failed') NOT NULL DEFAULT 'submitted',
  department_id INT NULL,
  assigned_staff_id INT NULL,
  security_flag TINYINT(1) NOT NULL DEFAULT 0,
  is_synthetic TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  completed_at TIMESTAMP NULL,
  INDEX idx_status (status), INDEX idx_student (student_id), INDEX idx_dept (department_id),
  FOREIGN KEY (student_id) REFERENCES users(id),
  FOREIGN KEY (department_id) REFERENCES departments(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS request_documents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL,
  doc_type VARCHAR(50) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_name VARCHAR(255) NOT NULL,
  mime VARCHAR(100) NOT NULL,
  size INT NOT NULL,
  uploaded_by INT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_req (request_id),
  FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS workflow_runs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL UNIQUE,
  status ENUM('queued','running','paused','completed','failed') NOT NULL DEFAULT 'queued',
  current_stage ENUM('classification','verification','routing','approval','document','notification') NOT NULL DEFAULT 'classification',
  pause_reason ENUM('clarification','approval') NULL,
  attempts INT NOT NULL DEFAULT 0,
  last_error VARCHAR(500) NULL,
  run_after TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  started_at TIMESTAMP NULL,
  finished_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_status (status),
  FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS workflow_checkpoints (
  id INT AUTO_INCREMENT PRIMARY KEY,
  run_id INT NOT NULL,
  request_id INT NOT NULL,
  stage VARCHAR(30) NOT NULL,
  next_stage VARCHAR(30) NULL,
  state JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_run (run_id),
  FOREIGN KEY (run_id) REFERENCES workflow_runs(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS clarifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL,
  source VARCHAR(30) NOT NULL,
  items JSON NOT NULL,
  message TEXT NOT NULL,
  status ENUM('open','answered') NOT NULL DEFAULT 'open',
  response JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  answered_at TIMESTAMP NULL,
  INDEX idx_req (request_id),
  FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS approvals (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL,
  department_id INT NOT NULL,
  status ENUM('pending','approved','rejected','clarify') NOT NULL DEFAULT 'pending',
  decided_by INT NULL,
  remarks VARCHAR(1000) NULL,
  decided_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_req (request_id),
  FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
  FOREIGN KEY (decided_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS generated_documents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL,
  approval_id INT NOT NULL,
  title VARCHAR(200) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_req (request_id),
  FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  request_id INT NULL,
  type VARCHAR(40) NOT NULL,
  title VARCHAR(200) NOT NULL,
  message VARCHAR(600) NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user (user_id, is_read),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS agent_memory (
  id INT AUTO_INCREMENT PRIMARY KEY,
  scope VARCHAR(20) NOT NULL,
  scope_id INT NOT NULL,
  mem_key VARCHAR(60) NOT NULL,
  value JSON NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_mem (scope, scope_id, mem_key)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NULL,
  run_id INT NULL,
  agent VARCHAR(40) NOT NULL,
  action VARCHAR(60) NOT NULL,
  status ENUM('success','failure','denied','flagged') NOT NULL DEFAULT 'success',
  decision_summary VARCHAR(1000) NULL,
  input_summary VARCHAR(500) NULL,
  output JSON NULL,
  duration_ms INT NULL,
  actor_user_id INT NULL,
  is_synthetic TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_req (request_id), INDEX idx_agent (agent), INDEX idx_created (created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tool_calls (
  id INT AUTO_INCREMENT PRIMARY KEY,
  agent VARCHAR(40) NOT NULL,
  tool VARCHAR(60) NOT NULL,
  allowed TINYINT(1) NOT NULL,
  request_id INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_agent (agent), INDEX idx_allowed (allowed)
) ENGINE=InnoDB;
