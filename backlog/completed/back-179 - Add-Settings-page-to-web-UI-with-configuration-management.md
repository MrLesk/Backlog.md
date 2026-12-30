---
id: BACK-179
title: Add Settings page to web UI with configuration management
status: Done
assignee:
  - '@claude'
created_date: '2025-07-12'
updated_date: '2025-07-15'
labels: []
dependencies: []
priority: medium
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Add a Settings button to the bottom left corner of the side navigation menu. Create a comprehensive Settings page that displays all Backlog configuration options with appropriate input controls. Users should be able to view and modify configuration values with proper validation and feedback.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Add Settings button at the bottom left of the side navigation menu
- [x] #2 Create /settings route in the web UI with proper navigation
- [x] #3 Add GET /api/config endpoint to retrieve current configuration
- [x] #4 Add PUT /api/config endpoint to update configuration values
- [x] #5 Display all configuration options organized into logical groups
- [x] #6 Use toggle switches for boolean settings (autoCommit autoOpenBrowser remoteOperations)
- [x] #7 Use text inputs for string settings (projectName defaultEditor backlogDirectory)
- [x] #8 Use number inputs for numeric settings (maxColumnWidth defaultPort)
- [x] #9 Use select dropdowns for predefined options (dateFormat)
- [x] #10 Show current values for all configuration fields
- [x] #11 Validate input values (port ranges editor availability etc)
- [x] #12 Provide save and cancel functionality with user feedback
- [x] #13 Show success/error messages for configuration updates
- [x] #14 Highlight Settings in navigation when active
- [x] #15 Maintain consistent layout and styling with existing pages
- [x] #16 Handle configuration loading and saving errors gracefully
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add Settings button to SideNavigation component
2. Create Settings page component with form layout
3. Organize configuration into logical groups:
   - Project Settings (name directory date format)
   - Workflow Settings (autoCommit defaultStatus defaultEditor)
   - Web UI Settings (port autoOpenBrowser)
   - Advanced Settings (remoteOperations maxColumnWidth)
4. Implement GET /api/config endpoint in server
5. Implement PUT /api/config endpoint with validation
6. Create appropriate input components for each config type
7. Add form state management and validation
8. Implement save/cancel functionality
9. Add success/error notification system
10. Update navigation routing and highlighting
11. Test all configuration changes end-to-end
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
IMPLEMENTATION SUMMARY:
- Added Settings button to the bottom left of the SideNavigation component with proper icons and styling
- Created comprehensive Settings.tsx component with form layout and state management
- Implemented GET /api/config and PUT /api/config endpoints with proper validation
- Updated API client to support full BacklogConfig type and updateConfig method
- Added /settings route to App.tsx router and server route configuration
- All configuration options are properly grouped and displayed with appropriate input controls
- Full validation implemented both client-side and server-side
- Success toast notifications integrated for configuration updates

FILES MODIFIED:
- src/web/components/SideNavigation.tsx - Added Settings button with navigation link
- src/web/components/Settings.tsx - New component for settings page
- src/web/lib/api.ts - Updated fetchConfig return type and added updateConfig method
- src/server/index.ts - Added config endpoints and validation logic
- src/web/App.tsx - Added Settings import and route

CONFIGURATION GROUPS:
Project Settings:
- projectName (text input)
- backlogDirectory (text input) 
- dateFormat (select: yyyy-mm-dd dd/mm/yyyy mm/dd/yyyy)

Workflow Settings:
- autoCommit (toggle switch)
- defaultStatus (select from statuses array)
- defaultEditor (text input with validation)

Web UI Settings:
- defaultPort (number input 1-65535)
- autoOpenBrowser (toggle switch)

Advanced Settings:
- remoteOperations (toggle switch)
- maxColumnWidth (number input)
- taskResolutionStrategy (select: most_recent most_progressed)

INPUT VALIDATION:
- Port numbers: 1-65535 range
- Editor commands: validate availability
- Directory paths: valid path format
- Project name: non-empty string

USER EXPERIENCE:
- Clear section headers and descriptions
- Inline validation with error messages
- Save/Cancel buttons with loading states
- Toast notifications for success/error
- Unsaved changes warning
- Reset to defaults option

API CONSIDERATIONS:
- Return only user-configurable fields
- Validate all input server-side
- Handle partial updates gracefully
- Maintain config file format consistency
<!-- SECTION:NOTES:END -->
