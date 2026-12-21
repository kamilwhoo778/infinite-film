char *StartJob(char *id, char *source, int magnet, char *directory, int seed, int upload, int download, char *selection);
char *JobStatuses(void);
char *JobFiles(char *id);
int SelectFiles(char *id, char *selection);
void PauseJob(char *id);
void ChangeLimits(int upload, int download);
void FreeDownloadResponse(char *value);

#import <MobileVLCKit/MobileVLCKit.h>
